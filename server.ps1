param(
    [int]$Port = 18642,
    [switch]$NoBrowser,
    [switch]$FloatApp
)

$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$WebDir = Join-Path $RootDir 'web'
$SampleDir = Join-Path $RootDir 'sample'
$BlueprintsDir = Join-Path $RootDir 'blueprints'
$BriefsDir = Join-Path $RootDir 'briefs'
$ChatDir = Join-Path $RootDir 'chat'
$RendersDir = Join-Path $RootDir 'renders'
$UploadsDir = Join-Path $RootDir 'uploads'
$PresetsDir = Join-Path $RootDir 'presets'
$McpDir = Join-Path $RootDir 'mcp'
[System.IO.Directory]::CreateDirectory($BlueprintsDir) | Out-Null
[System.IO.Directory]::CreateDirectory($BriefsDir) | Out-Null
[System.IO.Directory]::CreateDirectory($ChatDir) | Out-Null
[System.IO.Directory]::CreateDirectory($RendersDir) | Out-Null
[System.IO.Directory]::CreateDirectory($UploadsDir) | Out-Null
[System.IO.Directory]::CreateDirectory($PresetsDir) | Out-Null

$csharp = @'
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace KineticLyricsBridge
{
    public class LocalBridgeServer
    {
        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        [StructLayout(LayoutKind.Sequential)]
        private struct WINRECT { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
        [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out WINRECT lpRect);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
        [DllImport("user32.dll")] private static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out WINRECT pvAttribute, int cbAttribute);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_SHOWWINDOW = 0x0040;
        private const uint PW_RENDERFULLCONTENT = 0x00000002;
        private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        private static ImageCodecInfo _jpegCodec = null;

        private static ImageCodecInfo GetJpegCodec()
        {
            if (_jpegCodec != null) return _jpegCodec;
            foreach (var c in ImageCodecInfo.GetImageEncoders())
            {
                if (c.MimeType == "image/jpeg") { _jpegCodec = c; return c; }
            }
            return null;
        }

        private static bool GetCleanWindowBounds(IntPtr hWnd, out WINRECT rect)
        {
            if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(WINRECT))) == 0)
            {
                if (rect.Right - rect.Left > 30 && rect.Bottom - rect.Top > 30) return true;
            }
            return GetWindowRect(hWnd, out rect);
        }

        private static List<Dictionary<string, object>> ListCaptureableWindows()
        {
            var results = new List<Dictionary<string, object>>();
            var myPid = Process.GetCurrentProcess().Id;
            EnumWindows((hWnd, lParam) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                var sb = new StringBuilder(256);
                GetWindowText(hWnd, sb, sb.Capacity);
                string title = sb.ToString().Trim();
                if (string.IsNullOrEmpty(title)) return true;
                if (title.IndexOf("Yinsangc Lyrics Studio", StringComparison.OrdinalIgnoreCase) >= 0) return true;

                WINRECT r;
                bool iconic = IsIconic(hWnd);
                if (!iconic)
                {
                    if (!GetCleanWindowBounds(hWnd, out r)) return true;
                }
                else
                {
                    r = new WINRECT { Left = 0, Top = 0, Right = 0, Bottom = 0 };
                }
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                if (!iconic && (w < 260 || h < 180)) return true;

                uint pid = 0;
                GetWindowThreadProcessId(hWnd, out pid);
                if ((int)pid == myPid) return true;
                string procName = "";
                try { using (var p = Process.GetProcessById((int)pid)) procName = p.ProcessName ?? ""; } catch { }
                if (string.Equals(procName, "TextInputHost", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(procName, "NVIDIA Overlay", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(procName, "ApplicationFrameHost", StringComparison.OrdinalIgnoreCase) && title == "设置")
                {
                    return true;
                }

                bool isJianying = procName.IndexOf("Jianying", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("CapCut", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("VEDetector", StringComparison.OrdinalIgnoreCase) >= 0;
                bool isNle = isJianying
                    || procName.IndexOf("Premiere", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("Resolve", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("AfterFX", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("Vegas", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("PotPlayer", StringComparison.OrdinalIgnoreCase) >= 0
                    || procName.IndexOf("vlc", StringComparison.OrdinalIgnoreCase) >= 0;

                results.Add(new Dictionary<string, object>
                {
                    { "hwnd", hWnd.ToInt64().ToString() },
                    { "pid", (int)pid },
                    { "process", procName },
                    { "title", title },
                    { "width", w },
                    { "height", h },
                    { "minimized", iconic },
                    { "isJianying", isJianying },
                    { "isNle", isNle },
                    { "area", (long)w * (long)h }
                });
                return true;
            }, IntPtr.Zero);

            results.Sort((a, b) =>
            {
                int ja = (bool)a["isJianying"] ? 0 : ((bool)a["isNle"] ? 1 : 2);
                int jb = (bool)b["isJianying"] ? 0 : ((bool)b["isNle"] ? 1 : 2);
                if (ja != jb) return ja.CompareTo(jb);
                int ma = (bool)a["minimized"] ? 1 : 0;
                int mb = (bool)b["minimized"] ? 1 : 0;
                if (ma != mb) return ma.CompareTo(mb);
                long aa = Convert.ToInt64(a["area"]);
                long ab = Convert.ToInt64(b["area"]);
                return ab.CompareTo(aa);
            });
            return results;
        }

        private static bool IsBitmapMostlyBlack(Bitmap bmp, int sx, int sy, int sw, int sh)
        {
            if (bmp == null || sw < 4 || sh < 4) return true;
            int maxLuma = 0;
            for (int gy = 0; gy < 5; gy++)
            {
                int py = Math.Max(0, Math.Min(bmp.Height - 1, sy + (sh * (gy * 2 + 1)) / 10));
                for (int gx = 0; gx < 5; gx++)
                {
                    int px = Math.Max(0, Math.Min(bmp.Width - 1, sx + (sw * (gx * 2 + 1)) / 10));
                    Color c = bmp.GetPixel(px, py);
                    int luma = (c.R * 3 + c.G * 6 + c.B) / 10;
                    if (luma > maxLuma) maxLuma = luma;
                    if (maxLuma >= 8) return false;
                }
            }
            return true;
        }

        private Dictionary<string, object> DetectPlayerViewport(long reqHwnd)
        {
            var res = new Dictionary<string, object>();
            IntPtr targetHwnd = IntPtr.Zero;
            string targetTitle = "";
            var wins = ListCaptureableWindows();
            if (reqHwnd > 0)
            {
                string want = reqHwnd.ToString();
                foreach (var w in wins)
                {
                    if ((string)w["hwnd"] == want) { targetHwnd = new IntPtr(reqHwnd); targetTitle = (string)w["title"]; break; }
                }
            }
            else
            {
                foreach (var w in wins)
                {
                    if ((bool)w["isJianying"]) { targetHwnd = new IntPtr(long.Parse((string)w["hwnd"])); targetTitle = (string)w["title"]; break; }
                }
            }

            if (targetHwnd == IntPtr.Zero || !IsWindowVisible(targetHwnd))
            {
                res["ok"] = false; res["code"] = "not_found";
                res["error"] = "未检测到运行中的剪映专业版窗口，请先打开剪映草稿或在框选弹窗中选择目标窗口";
                return res;
            }
            if (IsIconic(targetHwnd))
            {
                res["ok"] = false; res["code"] = "minimized";
                res["error"] = "目标窗口当前处于最小化状态，请先展开窗口";
                return res;
            }

            WINRECT cleanR, fullR;
            GetWindowRect(targetHwnd, out fullR);
            if (!GetCleanWindowBounds(targetHwnd, out cleanR)) cleanR = fullR;
            int cleanW = Math.Max(64, cleanR.Right - cleanR.Left);
            int cleanH = Math.Max(64, cleanR.Bottom - cleanR.Top);

            // Stage 1: Probe native child windows (DirectX / OpenGL / Qt viewport widget if exposed)
            double bestScore = -1;
            double bestX = 0.28, bestY = 0.08, bestW = 0.44, bestH = 0.48;
            string bestMethod = "default";
            string bestClass = "";

            EnumChildWindows(targetHwnd, (chWnd, lParam) =>
            {
                if (!IsWindowVisible(chWnd)) return true;
                WINRECT cr;
                if (!GetWindowRect(chWnd, out cr)) return true;
                int cw = cr.Right - cr.Left;
                int ch = cr.Bottom - cr.Top;
                double wr = (double)cw / cleanW;
                double hr = (double)ch / cleanH;
                double xr = (double)(cr.Left - cleanR.Left) / cleanW;
                double yr = (double)(cr.Top - cleanR.Top) / cleanH;
                if (wr < 0.16 || wr > 0.86 || hr < 0.18 || hr > 0.80) return true;
                if (xr < -0.02 || yr < 0.02 || yr > 0.36) return true;
                double centerDist = Math.Abs((xr + wr * 0.5) - 0.50);
                if (centerDist > 0.26) return true;

                var clsSb = new StringBuilder(128);
                GetClassName(chWnd, clsSb, clsSb.Capacity);
                string cls = clsSb.ToString();
                double bonus = (cls.IndexOf("Render", StringComparison.OrdinalIgnoreCase) >= 0
                    || cls.IndexOf("Player", StringComparison.OrdinalIgnoreCase) >= 0
                    || cls.IndexOf("GL", StringComparison.OrdinalIgnoreCase) >= 0
                    || cls.IndexOf("D3D", StringComparison.OrdinalIgnoreCase) >= 0
                    || cls.IndexOf("Qt", StringComparison.OrdinalIgnoreCase) >= 0) ? 0.25 : 0.0;
                double score = wr * hr * (1.2 - centerDist) + bonus;
                if (score > bestScore)
                {
                    bestScore = score;
                    bestX = Math.Max(0, Math.Min(0.92, xr));
                    bestY = Math.Max(0, Math.Min(0.92, yr));
                    bestW = Math.Max(0.08, Math.Min(1.0 - bestX, wr));
                    bestH = Math.Max(0.08, Math.Min(1.0 - bestY, hr));
                    bestMethod = "child_hwnd";
                    bestClass = cls;
                }
                return true;
            }, IntPtr.Zero);

            // Stage 2: Visual viewport detection inside upper-center NLE player zone (handles single-HWND Qt/Electron!)
            try
            {
                int fullW = Math.Max(64, fullR.Right - fullR.Left);
                int fullH = Math.Max(64, fullR.Bottom - fullR.Top);
                int offX = Math.Max(0, cleanR.Left - fullR.Left);
                int offY = Math.Max(0, cleanR.Top - fullR.Top);
                using (var winBmp = new Bitmap(fullW, fullH, PixelFormat.Format32bppPArgb))
                {
                    bool okPw = false;
                    using (var g = Graphics.FromImage(winBmp))
                    {
                        IntPtr hdc = g.GetHdc();
                        try { okPw = PrintWindow(targetHwnd, hdc, PW_RENDERFULLCONTENT); }
                        finally { g.ReleaseHdc(hdc); }
                    }
                    if (!okPw || IsBitmapMostlyBlack(winBmp, offX + cleanW / 4, offY + cleanH / 6, cleanW / 2, cleanH / 2))
                    {
                        try
                        {
                            using (var g2 = Graphics.FromImage(winBmp))
                                g2.CopyFromScreen(fullR.Left, fullR.Top, 0, 0, new Size(fullW, fullH), CopyPixelOperation.SourceCopy);
                        }
                        catch { }
                    }

                    // Search ROI: either the detected child_hwnd bounds or standard upper-center NLE player region
                    double roiX = bestMethod == "child_hwnd" ? bestX : 0.18;
                    double roiY = bestMethod == "child_hwnd" ? bestY : 0.07;
                    double roiW = bestMethod == "child_hwnd" ? bestW : 0.64;
                    double roiH = bestMethod == "child_hwnd" ? bestH : 0.52;

                    int rx0 = offX + (int)Math.Round(roiX * cleanW);
                    int ry0 = offY + (int)Math.Round(roiY * cleanH);
                    int rw = Math.Max(32, Math.Min(fullW - rx0, (int)Math.Round(roiW * cleanW)));
                    int rh = Math.Max(32, Math.Min(fullH - ry0, (int)Math.Round(roiH * cleanH)));

                    // Downsample ROI to a fast 160x100 grid to detect bright/video content bounds & trim dark UI margins!
                    int gw = 160, gh = 100;
                    int[] rowBright = new int[gh];
                    int[] colBright = new int[gw];
                    for (int gy = 0; gy < gh; gy++)
                    {
                        int py = Math.Min(fullH - 1, ry0 + (gy * rh) / gh);
                        for (int gx = 0; gx < gw; gx++)
                        {
                            int px = Math.Min(fullW - 1, rx0 + (gx * rw) / gw);
                            Color c = winBmp.GetPixel(px, py);
                            int luma = (c.R * 3 + c.G * 6 + c.B) / 10;
                            int sat = Math.Max(c.R, Math.Max(c.G, c.B)) - Math.Min(c.R, Math.Min(c.G, c.B));
                            // Jianying dark UI chrome is uniform charcoal (luma ~16..34, sat < 8); real video has higher luma or chroma!
                            if (luma > 38 || sat > 18)
                            {
                                rowBright[gy]++;
                                colBright[gx]++;
                            }
                        }
                    }

                    int top = 0, bot = gh - 1, left = 0, right = gw - 1;
                    while (top < gh * 0.42 && rowBright[top] < 6) top++;
                    while (bot > gh * 0.58 && rowBright[bot] < 6) bot--;
                    while (left < gw * 0.42 && colBright[left] < 5) left++;
                    while (right > gw * 0.58 && colBright[right] < 5) right--;

                    if ((right - left) >= 24 && (bot - top) >= 20)
                    {
                        bestX = roiX + ((double)left / gw) * roiW;
                        bestY = roiY + ((double)top / gh) * roiH;
                        bestW = ((double)(right - left + 1) / gw) * roiW;
                        bestH = ((double)(bot - top + 1) / gh) * roiH;
                        bestMethod = bestMethod == "child_hwnd" ? "child_hwnd+trim" : "visual_detect";
                    }
                }
            }
            catch { }

            res["ok"] = true;
            res["hwnd"] = targetHwnd.ToInt64().ToString();
            res["title"] = targetTitle;
            res["method"] = bestMethod;
            res["className"] = bestClass;
            res["crop"] = new Dictionary<string, object>
            {
                { "x", Math.Round(bestX, 4) },
                { "y", Math.Round(bestY, 4) },
                { "w", Math.Round(bestW, 4) },
                { "h", Math.Round(bestH, 4) }
            };
            return res;
        }

        private static bool IsPlaintextJsonFile(string filePath)
        {
            if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath)) return false;
            try
            {
                using (var fs = File.OpenRead(filePath))
                {
                    byte[] buf = new byte[Math.Min(64, (int)fs.Length)];
                    int n = fs.Read(buf, 0, buf.Length);
                    int idx = 0;
                    if (n >= 3 && buf[0] == 0xEF && buf[1] == 0xBB && buf[2] == 0xBF) idx = 3;
                    while (idx < n && (buf[idx] == ' ' || buf[idx] == '\t' || buf[idx] == '\r' || buf[idx] == '\n')) idx++;
                    return idx < n && buf[idx] == (byte)'{';
                }
            }
            catch { return false; }
        }

        private Dictionary<string, string> ReadDraftVideoBindings()
        {
            var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            string p = Path.Combine(_presetsDir, "draft_video_bindings.json");
            if (!File.Exists(p)) return map;
            try
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(p, _utf8NoBom));
                if (obj != null)
                {
                    foreach (var kv in obj)
                    {
                        if (kv.Value != null) map[kv.Key] = kv.Value.ToString();
                    }
                }
            }
            catch { }
            return map;
        }

        private void SaveDraftVideoBinding(string draftName, string videoPath)
        {
            if (string.IsNullOrWhiteSpace(draftName)) return;
            lock (_libLock)
            {
                var map = ReadDraftVideoBindings();
                if (string.IsNullOrWhiteSpace(videoPath)) map.Remove(draftName);
                else map[draftName] = videoPath.Replace('\\', '/');
                string p = Path.Combine(_presetsDir, "draft_video_bindings.json");
                File.WriteAllText(p, _json.Serialize(map), _utf8NoBom);
            }
        }

        private static double GetDictDouble(Dictionary<string, object> d, string key, double defVal)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return defVal;
            try { return Convert.ToDouble(d[key], CultureInfo.InvariantCulture); } catch { return defVal; }
        }

        private static Dictionary<string, object> GetDictObj(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key)) return null;
            return d[key] as Dictionary<string, object>;
        }

        private static IEnumerable<object> GetDictArr(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return null;
            var arr = d[key] as object[];
            if (arr != null) return arr;
            var al = d[key] as System.Collections.ArrayList;
            if (al != null) { var l = new List<object>(); foreach (var x in al) l.Add(x); return l; }
            return null;
        }

        private Dictionary<string, object> BuildDraftTimelinePayload(string draftName)
        {
            var res = new Dictionary<string, object>();
            if (string.IsNullOrWhiteSpace(draftName) || draftName.Contains("..") || draftName.Contains("/") || draftName.Contains("\\"))
            {
                res["ok"] = false; res["error"] = "无效的草稿名称"; return res;
            }
            var roots = FindJianyingDraftRoots();
            string draftDir = null;
            foreach (var r in roots)
            {
                string cand = Path.Combine(r.Replace('/', '\\'), draftName);
                if (Directory.Exists(cand)) { draftDir = cand; break; }
            }
            if (string.IsNullOrEmpty(draftDir))
            {
                res["ok"] = false; res["error"] = "未找到草稿目录：" + draftName; return res;
            }

            string coverPath = Path.Combine(draftDir, "draft_cover.jpg");
            string coverUrl = "";
            if (File.Exists(coverPath))
            {
                _allowedMedia[coverPath] = true;
                coverUrl = "/api/local-media?path=" + Uri.EscapeDataString(coverPath.Replace('\\', '/'));
            }

            var bindings = ReadDraftVideoBindings();
            string boundVideo = "";
            string boundVideoUrl = "";
            if (bindings.ContainsKey(draftName))
            {
                string bvWin = bindings[draftName].Replace('/', '\\');
                if (File.Exists(bvWin))
                {
                    _allowedMedia[bvWin] = true;
                    boundVideo = bindings[draftName];
                    boundVideoUrl = "/api/local-media?path=" + Uri.EscapeDataString(boundVideo);
                }
            }

            string dcPath = Path.Combine(draftDir, "draft_content.json");
            bool hasDc = File.Exists(dcPath);
            bool isPlain = hasDc && IsPlaintextJsonFile(dcPath);

            res["ok"] = true;
            res["draftName"] = draftName;
            res["draftDir"] = draftDir.Replace('\\', '/');
            res["coverUrl"] = coverUrl;
            res["boundVideo"] = boundVideo;
            res["boundVideoUrl"] = boundVideoUrl;
            res["isEncrypted"] = hasDc && !isPlain;
            res["clips"] = new List<Dictionary<string, object>>();

            if (!hasDc || !isPlain)
            {
                res["mode"] = !string.IsNullOrEmpty(boundVideoUrl) ? "bound_video" : "encrypted";
                res["notice"] = !string.IsNullOrEmpty(boundVideoUrl)
                    ? "已加载草稿关联原片视频（60fps 时间轴同步）"
                    : "剪映 12.0.0 已对该草稿加密，已显示草稿高清封面；点「🎞️ 关联原片」可做 60fps 同步，或切到「📡 窗口捕获」看剪映实时滤镜特效";
                return res;
            }

            // Parse plaintext draft_content.json cleanly (videos, photos, trim ranges, speeds, transforms)
            try
            {
                var root = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(dcPath, _utf8NoBom));
                var canvasCfg = GetDictObj(root, "canvas_config");
                int cw = (int)GetDictDouble(canvasCfg, "width", 1920);
                int ch = (int)GetDictDouble(canvasCfg, "height", 1080);
                double durSec = GetDictDouble(root, "duration", 0) / 1000000.0;

                var mats = GetDictObj(root, "materials");
                var videoMap = new Dictionary<string, Dictionary<string, object>>(StringComparer.Ordinal);
                var videosArr = GetDictArr(mats, "videos");
                if (videosArr != null)
                {
                    foreach (var item in videosArr)
                    {
                        var vd = item as Dictionary<string, object>;
                        if (vd == null || !vd.ContainsKey("id") || vd["id"] == null) continue;
                        videoMap[vd["id"].ToString()] = vd;
                    }
                }
                var speedMap = new Dictionary<string, double>(StringComparer.Ordinal);
                var speedsArr = GetDictArr(mats, "speeds");
                if (speedsArr != null)
                {
                    foreach (var item in speedsArr)
                    {
                        var sd = item as Dictionary<string, object>;
                        if (sd == null || !sd.ContainsKey("id") || sd["id"] == null) continue;
                        speedMap[sd["id"].ToString()] = Math.Max(0.1, Math.Min(16.0, GetDictDouble(sd, "speed", 1.0)));
                    }
                }

                var clips = new List<Dictionary<string, object>>();
                var tracksArr = GetDictArr(root, "tracks");
                int vTrackIdx = 0;
                if (tracksArr != null)
                {
                    foreach (var tItem in tracksArr)
                    {
                        var td = tItem as Dictionary<string, object>;
                        if (td == null) continue;
                        string tType = td.ContainsKey("type") && td["type"] != null ? td["type"].ToString() : "";
                        if (!string.Equals(tType, "video", StringComparison.OrdinalIgnoreCase)) continue;
                        var segs = GetDictArr(td, "segments");
                        if (segs != null)
                        {
                            foreach (var sItem in segs)
                            {
                                var sd = sItem as Dictionary<string, object>;
                                if (sd == null) continue;
                                string matId = sd.ContainsKey("material_id") && sd["material_id"] != null ? sd["material_id"].ToString() : "";
                                if (string.IsNullOrEmpty(matId) || !videoMap.ContainsKey(matId)) continue;
                                var mat = videoMap[matId];
                                string rawPath = mat.ContainsKey("path") && mat["path"] != null ? mat["path"].ToString() : "";
                                if (string.IsNullOrEmpty(rawPath)) continue;
                                // Resolve Jianying draftpath placeholder cleanly
                                string resolved = Regex.Replace(rawPath, @"##_draftpath_placeholder_[^#]+_##", draftDir.Replace('\\', '/'));
                                string winPath = resolved.Replace('/', '\\');
                                string fname = Path.GetFileName(winPath);
                                // Skip our own exported lyric overlay clips (KL_L01_...) to prevent double lyrics!
                                if (fname.StartsWith("KL_L", StringComparison.OrdinalIgnoreCase) || fname.StartsWith("kinetic_lyrics", StringComparison.OrdinalIgnoreCase)) continue;

                                bool exists = File.Exists(winPath);
                                string mediaUrl = "";
                                if (exists)
                                {
                                    _allowedMedia[winPath] = true;
                                    mediaUrl = "/api/local-media?path=" + Uri.EscapeDataString(winPath.Replace('\\', '/'));
                                }

                                var tgt = GetDictObj(sd, "target_timerange");
                                var src = GetDictObj(sd, "source_timerange");
                                double targetStart = GetDictDouble(tgt, "start", 0) / 1000000.0;
                                double targetDur = GetDictDouble(tgt, "duration", 0) / 1000000.0;
                                double sourceStart = GetDictDouble(src, "start", 0) / 1000000.0;
                                double sourceDur = GetDictDouble(src, "duration", targetDur * 1000000.0) / 1000000.0;
                                if (targetDur <= 0.01) continue;

                                double spd = GetDictDouble(sd, "speed", 1.0);
                                var refs = GetDictArr(sd, "extra_material_refs");
                                if (refs != null)
                                {
                                    foreach (var rObj in refs)
                                    {
                                        string rid = rObj != null ? rObj.ToString() : "";
                                        if (speedMap.ContainsKey(rid)) { spd = speedMap[rid]; break; }
                                    }
                                }

                                var clipObj = GetDictObj(sd, "clip");
                                var scObj = GetDictObj(clipObj, "scale");
                                var trObj = GetDictObj(clipObj, "transform");
                                string mType = mat.ContainsKey("type") && mat["type"] != null ? mat["type"].ToString() : "video";
                                string ext = Path.GetExtension(winPath).ToLowerInvariant();
                                bool isPhoto = string.Equals(mType, "photo", StringComparison.OrdinalIgnoreCase)
                                    || ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" || ext == ".bmp";

                                clips.Add(new Dictionary<string, object>
                                {
                                    { "id", sd.ContainsKey("id") && sd["id"] != null ? sd["id"].ToString() : (matId + "_" + clips.Count) },
                                    { "trackIndex", vTrackIdx },
                                    { "type", isPhoto ? "photo" : "video" },
                                    { "name", fname },
                                    { "srcPath", winPath.Replace('\\', '/') },
                                    { "mediaUrl", mediaUrl },
                                    { "exists", exists },
                                    { "targetStart", Math.Round(targetStart, 4) },
                                    { "targetDur", Math.Round(targetDur, 4) },
                                    { "sourceStart", Math.Round(sourceStart, 4) },
                                    { "sourceDur", Math.Round(sourceDur, 4) },
                                    { "speed", Math.Round(Math.Max(0.1, Math.Min(16.0, spd)), 4) },
                                    { "scaleX", GetDictDouble(scObj, "x", 1.0) },
                                    { "scaleY", GetDictDouble(scObj, "y", 1.0) },
                                    { "tx", GetDictDouble(trObj, "x", 0.0) },
                                    { "ty", GetDictDouble(trObj, "y", 0.0) },
                                    { "rot", GetDictDouble(clipObj, "rotation", 0.0) },
                                    { "alpha", GetDictDouble(clipObj, "alpha", 1.0) }
                                });
                            }
                        }
                        vTrackIdx++;
                    }
                }

                res["canvasWidth"] = cw;
                res["canvasHeight"] = ch;
                res["durationSec"] = Math.Round(durSec, 3);
                res["clips"] = clips;
                res["mode"] = clips.Count > 0 ? "timeline" : (!string.IsNullOrEmpty(boundVideoUrl) ? "bound_video" : "empty");
                return res;
            }
            catch (Exception ex)
            {
                res["mode"] = !string.IsNullOrEmpty(boundVideoUrl) ? "bound_video" : "encrypted";
                res["notice"] = "解析草稿失败：" + ex.Message;
                return res;
            }
        }

        private byte[] CaptureWindowJpegBytes(long reqHwnd, double cropX, double cropY, double cropW, double cropH, int maxW, int quality, out string targetTitle, out int outW, out int outH, out string methodUsed, out string errCode)
        {
            targetTitle = "";
            outW = 0;
            outH = 0;
            methodUsed = "printwindow";
            errCode = "";

            IntPtr targetHwnd = IntPtr.Zero;
            var wins = ListCaptureableWindows();
            if (reqHwnd > 0)
            {
                string want = reqHwnd.ToString();
                foreach (var w in wins)
                {
                    if ((string)w["hwnd"] == want)
                    {
                        targetHwnd = new IntPtr(reqHwnd);
                        targetTitle = (string)w["title"];
                        break;
                    }
                }
            }
            else
            {
                foreach (var w in wins)
                {
                    if ((bool)w["isJianying"])
                    {
                        targetHwnd = new IntPtr(long.Parse((string)w["hwnd"]));
                        targetTitle = (string)w["title"];
                        break;
                    }
                }
            }

            if (targetHwnd == IntPtr.Zero || !IsWindowVisible(targetHwnd))
            {
                errCode = "not_found";
                return null;
            }
            if (IsIconic(targetHwnd))
            {
                errCode = "minimized";
                return null;
            }

            WINRECT fullR, cleanR;
            if (!GetWindowRect(targetHwnd, out fullR))
            {
                errCode = "rect_failed";
                return null;
            }
            GetCleanWindowBounds(targetHwnd, out cleanR);
            int fullW = Math.Max(1, fullR.Right - fullR.Left);
            int fullH = Math.Max(1, fullR.Bottom - fullR.Top);
            if (fullW < 32 || fullH < 32)
            {
                errCode = "rect_failed";
                return null;
            }

            // Offset of clean visible frame inside PrintWindow's full window rect
            int offX = Math.Max(0, cleanR.Left - fullR.Left);
            int offY = Math.Max(0, cleanR.Top - fullR.Top);
            int cleanW = Math.Max(32, Math.Min(fullW - offX, cleanR.Right - cleanR.Left));
            int cleanH = Math.Max(32, Math.Min(fullH - offY, cleanR.Bottom - cleanR.Top));

            int cx = offX + (int)Math.Round(Math.Max(0.0, Math.Min(0.95, cropX)) * cleanW);
            int cy = offY + (int)Math.Round(Math.Max(0.0, Math.Min(0.95, cropY)) * cleanH);
            int cw = Math.Max(16, (int)Math.Round(Math.Max(0.05, Math.Min(1.0 - cropX, cropW)) * cleanW));
            int ch = Math.Max(16, (int)Math.Round(Math.Max(0.05, Math.Min(1.0 - cropY, cropH)) * cleanH));
            if (cx + cw > fullW) cw = Math.Max(16, fullW - cx);
            if (cy + ch > fullH) ch = Math.Max(16, fullH - cy);

            using (var winBmp = new Bitmap(fullW, fullH, PixelFormat.Format32bppPArgb))
            {
                bool okPw = false;
                using (var g = Graphics.FromImage(winBmp))
                {
                    IntPtr hdc = g.GetHdc();
                    try { okPw = PrintWindow(targetHwnd, hdc, PW_RENDERFULLCONTENT); }
                    finally { g.ReleaseHdc(hdc); }
                }

                // Fallback to desktop CopyFromScreen if PrintWindow returned a blank/black GPU surface
                if (!okPw || IsBitmapMostlyBlack(winBmp, cx, cy, cw, ch))
                {
                    methodUsed = "screen_fallback";
                    try
                    {
                        using (var g2 = Graphics.FromImage(winBmp))
                        {
                            g2.CopyFromScreen(fullR.Left, fullR.Top, 0, 0, new Size(fullW, fullH), CopyPixelOperation.SourceCopy);
                        }
                    }
                    catch { }
                }

                int dstW = cw;
                int dstH = ch;
                if (maxW > 0 && dstW > maxW)
                {
                    double sc = (double)maxW / dstW;
                    dstW = maxW;
                    dstH = Math.Max(16, (int)Math.Round(dstH * sc));
                }
                outW = dstW;
                outH = dstH;

                using (var outBmp = new Bitmap(dstW, dstH, PixelFormat.Format24bppRgb))
                {
                    using (var og = Graphics.FromImage(outBmp))
                    {
                        og.CompositingQuality = CompositingQuality.HighSpeed;
                        og.InterpolationMode = InterpolationMode.HighQualityBilinear;
                        og.SmoothingMode = SmoothingMode.None;
                        og.DrawImage(winBmp, new Rectangle(0, 0, dstW, dstH), new Rectangle(cx, cy, cw, ch), GraphicsUnit.Pixel);
                    }

                    using (var ms = new MemoryStream())
                    {
                        var codec = GetJpegCodec();
                        if (codec != null)
                        {
                            using (var ep = new EncoderParameters(1))
                            {
                                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)Math.Max(45, Math.Min(95, quality)));
                                outBmp.Save(ms, codec, ep);
                            }
                        }
                        else
                        {
                            outBmp.Save(ms, ImageFormat.Jpeg);
                        }
                        return ms.ToArray();
                    }
                }
            }
        }

        public static bool SetStudioWindowTopMost(bool topMost, bool dockRight, bool expand)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows((hWnd, lParam) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                var sb = new StringBuilder(256);
                GetWindowText(hWnd, sb, sb.Capacity);
                string title = sb.ToString();
                if (title.IndexOf("Yinsangc Lyrics Studio", StringComparison.OrdinalIgnoreCase) >= 0 || title.IndexOf("Kinetic Lyrics Studio", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    found = hWnd;
                    return false;
                }
                return true;
            }, IntPtr.Zero);

            if (found == IntPtr.Zero) return false;
            IntPtr zOrder = topMost ? HWND_TOPMOST : HWND_NOTOPMOST;
            if (dockRight)
            {
                var wa = Screen.PrimaryScreen.WorkingArea;
                int w = Math.Min(475, Math.Max(420, (int)(wa.Width * 0.30)));
                int h = Math.Max(680, wa.Height - 24);
                int x = wa.Right - w - 10;
                int y = wa.Top + 12;
                return SetWindowPos(found, zOrder, x, y, w, h, SWP_SHOWWINDOW);
            }
            if (expand)
            {
                var wa = Screen.PrimaryScreen.WorkingArea;
                int w = Math.Min(1440, wa.Width - 40);
                int h = Math.Min(900, wa.Height - 40);
                int x = wa.Left + (wa.Width - w) / 2;
                int y = wa.Top + (wa.Height - h) / 2;
                return SetWindowPos(found, zOrder, x, y, w, h, SWP_SHOWWINDOW);
            }
            return SetWindowPos(found, zOrder, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
        }
        private readonly string _webDir;
        private readonly string _sampleDir;
        private readonly string _blueprintsDir;
        private readonly string _briefsDir;
        private readonly string _chatDir;
        private readonly string _rendersDir;
        private readonly string _uploadsDir;
        private readonly string _presetsDir;
        private readonly string _mcpDir;
        private readonly string _rootDir;
        private readonly string _modelsDir;
        private readonly object _chatLock = new object();
        private readonly object _busLock = new object();
        private readonly object _jyLock = new object();
        private readonly object _regLock = new object();
        private readonly object _libLock = new object();
        private readonly UTF8Encoding _utf8NoBom = new UTF8Encoding(false);
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
        private readonly ConcurrentDictionary<string, bool> _allowedMedia = new ConcurrentDictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        private readonly ConcurrentDictionary<string, string> _videoStreams = new ConcurrentDictionary<string, string>();
        private readonly ConcurrentDictionary<string, string> _videoStreamFinal = new ConcurrentDictionary<string, string>();
        private readonly ConcurrentDictionary<string, AlignJobState> _alignJobs = new ConcurrentDictionary<string, AlignJobState>();

        private class AlignJobState
        {
            public string JobId;
            public volatile bool Running;
            public volatile bool Done;
            public volatile bool Ok;
            public volatile bool Cancelled;
            public int Pct;
            public string Msg = "";
            public string Error = "";
            public object ResultObj;
            public Process Proc;
            public readonly object Sync = new object();
        }
        private string _studioStateJson = "null";
        private long _studioLastSeenMs = 0;
        private int _cmdSeq = 0;
        private readonly List<Dictionary<string, object>> _cmdQueue = new List<Dictionary<string, object>>();
        private readonly ConcurrentDictionary<string, string> _cmdResults = new ConcurrentDictionary<string, string>();
        private Process _jyBridgeProc = null;
        private int _jyBridgePort = 0;
        private TcpListener _listener;
        private volatile bool _running;
        public int BoundPort { get; private set; }

        public LocalBridgeServer(string webDir, string sampleDir, string blueprintsDir, string briefsDir, string chatDir, string rendersDir, string uploadsDir, string presetsDir, string mcpDir)
        {
            _webDir = webDir;
            _sampleDir = sampleDir;
            _blueprintsDir = blueprintsDir;
            _briefsDir = briefsDir;
            _chatDir = chatDir;
            _rendersDir = rendersDir;
            _uploadsDir = uploadsDir;
            _presetsDir = presetsDir;
            _mcpDir = mcpDir;
            _rootDir = Path.GetDirectoryName((webDir ?? "").TrimEnd('\\', '/')) ?? "";
            _modelsDir = Path.Combine(_rootDir, "models");
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;
        }

        private Dictionary<string, object> GetAiAlignStatus()
        {
            string alignerExe = Path.Combine(_modelsDir, "aligner", "YinsangcVocalAligner.exe");
            string vocalSep = Path.Combine(_modelsDir, "Kim_Vocal_2.onnx");
            string senseVoice = Path.Combine(_modelsDir, "sensevoice", "model.int8.onnx");
            string tokens = Path.Combine(_modelsDir, "sensevoice", "tokens.txt");
            bool hasExe = File.Exists(alignerExe);
            bool hasVocal = File.Exists(vocalSep);
            bool hasCtc = File.Exists(senseVoice) && File.Exists(tokens);
            bool ready = hasExe && hasCtc;
            return new Dictionary<string, object>
            {
                { "ok", true },
                { "ready", ready },
                { "hasAlignerExe", hasExe },
                { "hasVocalSepModel", hasVocal },
                { "hasSenseVoiceModel", hasCtc },
                { "modelsDir", _modelsDir.Replace('\\', '/') },
                { "alignerExe", alignerExe.Replace('\\', '/') }
            };
        }

        private void CancelAllRunningAlignJobs()
        {
            foreach (var kv in _alignJobs)
            {
                var j = kv.Value;
                if (j != null && j.Running)
                {
                    j.Cancelled = true;
                    j.Running = false;
                    j.Done = true;
                    lock (j.Sync)
                    {
                        j.Msg = "已取消本地 AI 对齐";
                        try { if (j.Proc != null && !j.Proc.HasExited) j.Proc.Kill(); } catch { }
                    }
                }
            }
        }

        private static string SafeSubdirName(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            var sb = new StringBuilder();
            foreach (char ch in raw)
            {
                if (char.IsLetterOrDigit(ch) || ch == '_' || ch == '-' || (ch >= 0x4e00 && ch <= 0x9fa5))
                    sb.Append(ch);
                else if (ch == ' ')
                    sb.Append('_');
            }
            string res = sb.ToString().Trim('_', '-');
            if (res.Length > 48) res = res.Substring(0, 48);
            return res;
        }

        private bool IsSafeInPlaceTarget(string rawPath)
        {
            if (string.IsNullOrEmpty(rawPath)) return false;
            try
            {
                string full = Path.GetFullPath(rawPath.Replace('/', '\\'));
                string ext = Path.GetExtension(full).ToLowerInvariant();
                if (ext != ".mp4" && ext != ".mov") return false;

                string rendersFull = Path.GetFullPath(_rendersDir).TrimEnd('\\') + "\\";
                if (full.StartsWith(rendersFull, StringComparison.OrdinalIgnoreCase)) return true;

                string savedAssetDir = ReadSavedConfigValue("assetExportDir");
                if (!string.IsNullOrEmpty(savedAssetDir))
                {
                    string assetFull = Path.GetFullPath(savedAssetDir.Replace('/', '\\')).TrimEnd('\\') + "\\";
                    if (full.StartsWith(assetFull, StringComparison.OrdinalIgnoreCase)) return true;
                }

                foreach (string draftRoot in FindJianyingDraftRoots())
                {
                    if (string.IsNullOrEmpty(draftRoot)) continue;
                    string drFull = Path.GetFullPath(draftRoot.Replace('/', '\\')).TrimEnd('\\') + "\\";
                    if (full.StartsWith(drFull, StringComparison.OrdinalIgnoreCase) &&
                        full.IndexOf("\\Resources\\", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        return true;
                    }
                }
                return false;
            }
            catch { return false; }
        }

        private static long NowMs()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        private string FindNodeExe()
        {
            string localNode = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\nodejs\node.exe");
            if (File.Exists(localNode)) return localNode;
            string progNode = @"C:\Program Files\nodejs\node.exe";
            if (File.Exists(progNode)) return progNode;
            return "node.exe";
        }

        private int EnsureJyBridgeRunning()
        {
            lock (_jyLock)
            {
                if (_jyBridgeProc != null && !_jyBridgeProc.HasExited && _jyBridgePort > 0)
                {
                    return _jyBridgePort;
                }
                string scriptPath = Path.Combine(_mcpDir, "jy-bridge.js");
                if (!File.Exists(scriptPath))
                {
                    throw new Exception("找不到 mcp\\jy-bridge.js");
                }
                int port = BoundPort + 100;
                var psi = new ProcessStartInfo
                {
                    FileName = FindNodeExe(),
                    Arguments = "\"" + scriptPath + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = false,
                    RedirectStandardError = false
                };
                psi.EnvironmentVariables["JY_BRIDGE_PORT"] = port.ToString();
                _jyBridgeProc = Process.Start(psi);
                _jyBridgePort = port;
            }
            // Wait until jy-bridge HTTP port is ready (up to 6s)
            for (int i = 0; i < 30; i++)
            {
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + _jyBridgePort + "/health");
                    req.Timeout = 1000;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    {
                        if ((int)resp.StatusCode == 200) return _jyBridgePort;
                    }
                }
                catch { Thread.Sleep(200); }
            }
            return _jyBridgePort;
        }

        public void Start(int startPort)
        {
            for (int p = startPort; p < startPort + 25; p++)
            {
                TcpListener tryL = new TcpListener(IPAddress.Loopback, p);
                try
                {
                    tryL.Start();
                    _listener = tryL;
                    BoundPort = p;
                    _running = true;
                    break;
                }
                catch
                {
                    try { tryL.Stop(); } catch { }
                }
            }
            if (_listener == null)
            {
                throw new Exception("Unable to bind localhost TCP port near " + startPort);
            }
        }

        public void ServeForever()
        {
            while (_running)
            {
                try
                {
                    TcpClient client = _listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
                }
                catch
                {
                    if (!_running) break;
                }
            }
        }

        public void Stop()
        {
            _running = false;
            try { if (_listener != null) _listener.Stop(); } catch { }
            try { if (_jyBridgeProc != null && !_jyBridgeProc.HasExited) _jyBridgeProc.Kill(); } catch { }
            CancelAllRunningAlignJobs();
        }

        private void HandleClient(TcpClient client)
        {
            using (client)
            {
                client.ReceiveTimeout = 30000;
                client.SendTimeout = 60000;
                using (NetworkStream ns = client.GetStream())
                {
                    try
                    {
                        byte[] headerBytes = ReadHeaders(ns);
                        if (headerBytes == null || headerBytes.Length == 0) return;

                        string headerText = Encoding.ASCII.GetString(headerBytes);
                        string[] lines = headerText.Split(new[] { "\r\n" }, StringSplitOptions.None);
                        if (lines.Length == 0) return;

                        string[] reqLine = lines[0].Split(' ');
                        if (reqLine.Length < 2) return;
                        string method = reqLine[0].ToUpperInvariant();
                        string rawUrl = reqLine[1];

                        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                        for (int i = 1; i < lines.Length; i++)
                        {
                            int colon = lines[i].IndexOf(':');
                            if (colon > 0)
                            {
                                string k = lines[i].Substring(0, colon).Trim();
                                string v = lines[i].Substring(colon + 1).Trim();
                                headers[k] = v;
                            }
                        }

                        long contentLen = 0;
                        if (headers.ContainsKey("Content-Length"))
                        {
                            long.TryParse(headers["Content-Length"], out contentLen);
                        }

                        byte[] body = new byte[0];
                        if (contentLen > 0)
                        {
                            body = ReadExact(ns, (int)contentLen);
                        }

                        string path = rawUrl;
                        string queryStr = "";
                        int qIdx = rawUrl.IndexOf('?');
                        if (qIdx >= 0)
                        {
                            path = rawUrl.Substring(0, qIdx);
                            queryStr = rawUrl.Substring(qIdx + 1);
                        }
                        var query = ParseQuery(queryStr);

                        RouteRequest(ns, method, path, query, headers, body);
                    }
                    catch (Exception ex)
                    {
                        try
                        {
                            SendJson(ns, 500, new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
                        }
                        catch { }
                    }
                }
            }
        }

        private static byte[] ReadHeaders(NetworkStream ns)
        {
            using (var ms = new MemoryStream())
            {
                int prev3 = -1, prev2 = -1, prev1 = -1;
                while (ms.Length < 65536)
                {
                    int b = ns.ReadByte();
                    if (b < 0) return null;
                    ms.WriteByte((byte)b);
                    if (prev3 == '\r' && prev2 == '\n' && prev1 == '\r' && b == '\n')
                    {
                        return ms.ToArray();
                    }
                    prev3 = prev2; prev2 = prev1; prev1 = b;
                }
                return ms.ToArray();
            }
        }

        private static byte[] ReadExact(NetworkStream ns, int count)
        {
            byte[] buf = new byte[count];
            int offset = 0;
            while (offset < count)
            {
                int read = ns.Read(buf, offset, count - offset);
                if (read <= 0) break;
                offset += read;
            }
            if (offset < count) Array.Resize(ref buf, offset);
            return buf;
        }

        private static Dictionary<string, string> ParseQuery(string qs)
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrEmpty(qs)) return dict;
            foreach (string part in qs.Split('&'))
            {
                if (string.IsNullOrEmpty(part)) continue;
                int eq = part.IndexOf('=');
                if (eq >= 0)
                {
                    string k = Uri.UnescapeDataString(part.Substring(0, eq).Replace('+', ' '));
                    string v = Uri.UnescapeDataString(part.Substring(eq + 1).Replace('+', ' '));
                    dict[k] = v;
                }
                else
                {
                    dict[Uri.UnescapeDataString(part)] = "";
                }
            }
            return dict;
        }

        private void RouteRequest(NetworkStream ns, string method, string path, Dictionary<string, string> query, Dictionary<string, string> headers, byte[] body)
        {
            if (method == "OPTIONS")
            {
                SendRaw(ns, 204, "text/plain", new byte[0]);
                return;
            }

            if (path == "/api/config" && method == "GET")
            {
                var found = FindJianyingDraftRoots();
                string savedAsset = ReadSavedConfigValue("assetExportDir");
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "draftRoot", found[0] },
                    { "detectedPaths", found },
                    { "rendersDir", _rendersDir.Replace('\\', '/') },
                    { "assetExportDir", !string.IsNullOrEmpty(savedAsset) ? savedAsset : _rendersDir.Replace('\\', '/') },
                    { "platform", "windows" },
                    { "port", BoundPort }
                });
                return;
            }

            if (path == "/api/config/draft-root" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string rawRoot = obj != null && obj.ContainsKey("draftRoot") && obj["draftRoot"] != null ? obj["draftRoot"].ToString().Trim() : "";
                if (string.IsNullOrEmpty(rawRoot))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "请提供有效的剪映草稿目录" } });
                    return;
                }
                string norm = rawRoot.Replace('\\', '/').TrimEnd('/');
                SaveConfigValue("draftRoot", norm);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "draftRoot", norm },
                    { "exists", Directory.Exists(norm.Replace('/', '\\')) }
                });
                return;
            }

            if (path == "/api/config/asset-dir" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string rawDir = obj != null && obj.ContainsKey("assetExportDir") && obj["assetExportDir"] != null ? obj["assetExportDir"].ToString().Trim() : "";
                if (string.IsNullOrEmpty(rawDir))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "请提供有效的素材保存目录" } });
                    return;
                }
                string norm = rawDir.Replace('\\', '/').TrimEnd('/');
                SaveConfigValue("assetExportDir", norm);
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "assetExportDir", norm } });
                return;
            }

            // ---- Live Jianying / NLE Window Preview Capture (Single Snapshot, Continuous Live Feed & Auto Viewport Detect) ----
            if (path == "/api/capture/windows" && method == "GET")
            {
                var wins = ListCaptureableWindows();
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "windows", wins } });
                return;
            }

            if (path == "/api/capture/detect-viewport" && method == "GET")
            {
                long reqHwnd = 0;
                if (query.ContainsKey("hwnd") && query["hwnd"] != "auto") long.TryParse(query["hwnd"], out reqHwnd);
                var detected = DetectPlayerViewport(reqHwnd);
                int status = (bool)detected["ok"] ? 200 : ((detected.ContainsKey("code") && detected["code"].ToString() == "minimized") ? 409 : 404);
                SendJson(ns, status, detected);
                return;
            }

            if (path == "/api/drafts/list" && method == "GET")
            {
                var roots = FindJianyingDraftRoots();
                string root = roots.Count > 0 ? roots[0].Replace('/', '\\') : "";
                var bindings = ReadDraftVideoBindings();
                var list = new List<Dictionary<string, object>>();
                if (!string.IsNullOrEmpty(root) && Directory.Exists(root))
                {
                    var dirs = new DirectoryInfo(root).GetDirectories();
                    Array.Sort(dirs, (a, b) => b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc));
                    foreach (var di in dirs)
                    {
                        string dc = Path.Combine(di.FullName, "draft_content.json");
                        bool hasDc = File.Exists(dc);
                        if (!hasDc && !File.Exists(Path.Combine(di.FullName, "draft_cover.jpg"))) continue;
                        bool isPlain = hasDc && IsPlaintextJsonFile(dc);
                        string bv = bindings.ContainsKey(di.Name) ? bindings[di.Name] : "";
                        if (!string.IsNullOrEmpty(bv) && !File.Exists(bv.Replace('/', '\\'))) bv = "";
                        list.Add(new Dictionary<string, object>
                        {
                            { "name", di.Name },
                            { "modifiedAt", di.LastWriteTime.ToString("yyyy-MM-dd HH:mm") },
                            { "hasDraftContent", hasDc },
                            { "isEncrypted", hasDc && !isPlain },
                            { "hasCover", File.Exists(Path.Combine(di.FullName, "draft_cover.jpg")) },
                            { "boundVideo", bv }
                        });
                        if (list.Count >= 60) break;
                    }
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "draftRoot", root.Replace('\\', '/') }, { "drafts", list } });
                return;
            }

            if (path == "/api/drafts/timeline" && method == "GET")
            {
                string dName = query.ContainsKey("draft") ? query["draft"] : "";
                var payload = BuildDraftTimelinePayload(dName);
                SendJson(ns, (bool)payload["ok"] ? 200 : 404, payload);
                return;
            }

            if (path == "/api/drafts/bind-video" && method == "POST")
            {
                string draftName = "";
                string explicitPath = "";
                bool clearBind = false;
                if (body != null && body.Length > 0)
                {
                    var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                    if (req != null)
                    {
                        if (req.ContainsKey("draft") && req["draft"] != null) draftName = req["draft"].ToString();
                        if (req.ContainsKey("path") && req["path"] != null) explicitPath = req["path"].ToString();
                        if (req.ContainsKey("clear") && req["clear"] != null) clearBind = Convert.ToBoolean(req["clear"]);
                    }
                }
                if (string.IsNullOrWhiteSpace(draftName))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "请先选择一个剪映草稿" } });
                    return;
                }
                if (clearBind)
                {
                    SaveDraftVideoBinding(draftName, "");
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "cleared", true } });
                    return;
                }
                string chosen = explicitPath;
                if (string.IsNullOrWhiteSpace(chosen))
                {
                    chosen = RunSta(() =>
                    {
                        Application.EnableVisualStyles();
                        using (var owner = new Form { TopMost = true, ShowInTaskbar = false, StartPosition = FormStartPosition.CenterScreen })
                        using (var dlg = new OpenFileDialog())
                        {
                            dlg.Title = "为草稿「" + draftName + "」关联原片或低清代理视频（60fps 时间轴同步预览）";
                            dlg.Filter = "视频文件 (*.mp4;*.mov;*.webm;*.mkv)|*.mp4;*.mov;*.webm;*.mkv|所有文件 (*.*)|*.*";
                            if (dlg.ShowDialog(owner) == DialogResult.OK) return dlg.FileName;
                            return null;
                        }
                    });
                }
                if (string.IsNullOrWhiteSpace(chosen) || !File.Exists(chosen.Replace('/', '\\')))
                {
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "cancelled", true } });
                    return;
                }
                string winP = chosen.Replace('/', '\\');
                _allowedMedia[winP] = true;
                SaveDraftVideoBinding(draftName, winP);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "draft", draftName },
                    { "path", winP.Replace('\\', '/') },
                    { "mediaUrl", "/api/local-media?path=" + Uri.EscapeDataString(winP.Replace('\\', '/')) }
                });
                return;
            }

            if (path == "/api/capture/frame" && method == "GET")
            {
                long reqHwnd = 0;
                if (query.ContainsKey("hwnd") && query["hwnd"] != "auto")
                {
                    long.TryParse(query["hwnd"], out reqHwnd);
                }
                bool fullWin = query.ContainsKey("full") && (query["full"] == "1" || query["full"] == "true");
                double cx = 0.0, cy = 0.0, cw = 1.0, ch = 1.0;
                if (!fullWin)
                {
                    // Default Jianying Pro 12.0.0 center preview viewport; overridden once user sets custom crop
                    cx = 0.28; cy = 0.08; cw = 0.44; ch = 0.48;
                    if (query.ContainsKey("crop") && !string.IsNullOrWhiteSpace(query["crop"]))
                    {
                        var segs = query["crop"].Split(',');
                        if (segs.Length == 4)
                        {
                            double px, py, pw, ph;
                            if (double.TryParse(segs[0], NumberStyles.Float, CultureInfo.InvariantCulture, out px)
                                && double.TryParse(segs[1], NumberStyles.Float, CultureInfo.InvariantCulture, out py)
                                && double.TryParse(segs[2], NumberStyles.Float, CultureInfo.InvariantCulture, out pw)
                                && double.TryParse(segs[3], NumberStyles.Float, CultureInfo.InvariantCulture, out ph))
                            {
                                cx = Math.Max(0.0, Math.Min(0.95, px));
                                cy = Math.Max(0.0, Math.Min(0.95, py));
                                cw = Math.Max(0.05, Math.Min(1.0 - cx, pw));
                                ch = Math.Max(0.05, Math.Min(1.0 - cy, ph));
                            }
                        }
                    }
                }
                int maxW = fullWin ? 1280 : 1280;
                if (query.ContainsKey("maxW")) int.TryParse(query["maxW"], out maxW);
                int quality = 80;
                if (query.ContainsKey("q")) int.TryParse(query["q"], out quality);

                string targetTitle, methodUsed, errCode;
                int outW, outH;
                byte[] jpeg = CaptureWindowJpegBytes(reqHwnd, cx, cy, cw, ch, maxW, quality, out targetTitle, out outW, out outH, out methodUsed, out errCode);
                if (jpeg == null || jpeg.Length == 0)
                {
                    if (errCode == "minimized")
                    {
                        SendJson(ns, 409, new Dictionary<string, object> {
                            { "ok", false }, { "code", "minimized" },
                            { "error", "目标剪映窗口当前处于最小化状态，请先展开窗口（无需置顶，不要最小化即可捕获）" }
                        });
                    }
                    else
                    {
                        SendJson(ns, 404, new Dictionary<string, object> {
                            { "ok", false }, { "code", "not_found" },
                            { "error", "未检测到运行中的剪映专业版窗口，请先打开剪映草稿，或点击「✂ 框选画面区」手动指定目标窗口" }
                        });
                    }
                    return;
                }
                string extra = "X-Capture-Width: " + outW + "\r\n"
                    + "X-Capture-Height: " + outH + "\r\n"
                    + "X-Capture-Method: " + methodUsed + "\r\n"
                    + "X-Capture-Title: " + Uri.EscapeDataString(targetTitle ?? "") + "\r\n";
                SendRaw(ns, 200, "image/jpeg", jpeg, extra);
                return;
            }

            if (path == "/api/pick-folder" && method == "POST")
            {
                string purpose = "draft";
                string initHint = "";
                if (body != null && body.Length > 0)
                {
                    try
                    {
                        var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                        if (req != null && req.ContainsKey("purpose") && req["purpose"] != null) purpose = req["purpose"].ToString();
                        if (req != null && req.ContainsKey("initialPath") && req["initialPath"] != null) initHint = req["initialPath"].ToString();
                    }
                    catch { }
                }
                var found = FindJianyingDraftRoots();
                string defaultInit = !string.IsNullOrEmpty(initHint)
                    ? initHint
                    : (purpose == "assets" ? (ReadSavedConfigValue("assetExportDir") != "" ? ReadSavedConfigValue("assetExportDir") : _rendersDir) : found[0]);
                string desc = purpose == "assets"
                    ? "请选择独立动态歌词视频素材的保存目录（导出后可直接拖进剪映人工调时间轴）"
                    : "请选择剪映专业版 12.0.0 的草稿根目录（通常为 com.lveditor.draft 或 JianyingPro Drafts）";

                string picked = RunSta(() =>
                {
                    Application.EnableVisualStyles();
                    using (var owner = new Form { TopMost = true, ShowInTaskbar = false, StartPosition = FormStartPosition.CenterScreen })
                    using (var dlg = new FolderBrowserDialog())
                    {
                        dlg.Description = desc;
                        string initWin = defaultInit.Replace('/', '\\');
                        if (Directory.Exists(initWin)) dlg.SelectedPath = initWin;
                        if (dlg.ShowDialog(owner) == DialogResult.OK) return dlg.SelectedPath;
                        return null;
                    }
                });
                if (!string.IsNullOrEmpty(picked))
                {
                    string norm = picked.Replace('\\', '/').TrimEnd('/');
                    SaveConfigValue(purpose == "assets" ? "assetExportDir" : "draftRoot", norm);
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "path", norm } });
                }
                else
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "cancelled", true } });
                return;
            }

            if (path == "/api/pick-file" && method == "POST")
            {
                string kind = "video";
                if (body.Length > 0)
                {
                    var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                    if (obj != null && obj.ContainsKey("kind") && obj["kind"] != null) kind = obj["kind"].ToString();
                }
                string picked = RunSta(() =>
                {
                    Application.EnableVisualStyles();
                    using (var owner = new Form { TopMost = true, ShowInTaskbar = false, StartPosition = FormStartPosition.CenterScreen })
                    using (var dlg = new OpenFileDialog())
                    {
                        dlg.Title = kind == "audio" ? "选择歌曲音频文件" : "选择背景视频文件";
                        dlg.Filter = kind == "audio"
                            ? "音频文件 (*.mp3;*.wav;*.m4a;*.flac;*.ogg;*.aac;*.mp4)|*.mp3;*.wav;*.m4a;*.flac;*.ogg;*.aac;*.mp4|所有文件 (*.*)|*.*"
                            : "视频文件 (*.mp4;*.mov;*.webm;*.mkv)|*.mp4;*.mov;*.webm;*.mkv|所有文件 (*.*)|*.*";
                        if (dlg.ShowDialog(owner) == DialogResult.OK) return dlg.FileName;
                        return null;
                    }
                });
                if (!string.IsNullOrEmpty(picked) && File.Exists(picked))
                {
                    _allowedMedia[picked] = true;
                    var fi = new FileInfo(picked);
                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "path", picked.Replace('\\', '/') },
                        { "name", fi.Name },
                        { "size", fi.Length }
                    });
                }
                else
                {
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "cancelled", true } });
                }
                return;
            }

            if (path == "/api/local-media" && method == "GET")
            {
                string qPath = query.ContainsKey("path") ? query["path"] : "";
                string winPath = qPath.Replace('/', '\\');
                if (string.IsNullOrEmpty(winPath) || !_allowedMedia.ContainsKey(winPath) || !File.Exists(winPath))
                {
                    SendJson(ns, 403, new Dictionary<string, object> { { "ok", false }, { "error", "Forbidden" } });
                    return;
                }
                string rangeHdr = headers.ContainsKey("Range") ? headers["Range"] : null;
                ServeFileWithRange(ns, winPath, rangeHdr);
                return;
            }

            if (path == "/api/video-stream/init" && method == "POST")
            {
                string target = query.ContainsKey("target") ? query["target"] : "";
                string dRoot = (query.ContainsKey("root") ? query["root"] : "").Replace('/', '\\');
                string dName = query.ContainsKey("draft") ? query["draft"] : "";
                string fName = query.ContainsKey("file") ? Path.GetFileName(query["file"]) : "";
                string fullFile;
                string finalFile = null;
                if (target == "inplace")
                {
                    string destRaw = (query.ContainsKey("destPath") ? query["destPath"] : "").Replace('/', '\\');
                    if (!IsSafeInPlaceTarget(destRaw))
                    {
                        SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "不允许原地覆盖该路径（仅限 renders 或剪映草稿 Resources 目录下的 .mp4/.mov）" } });
                        return;
                    }
                    finalFile = Path.GetFullPath(destRaw);
                    Directory.CreateDirectory(Path.GetDirectoryName(finalFile));
                    fullFile = finalFile + ".kl_tmp_" + Guid.NewGuid().ToString("N").Substring(0, 8);
                }
                else if (target == "folder")
                {
                    string dirRaw = (query.ContainsKey("dir") ? query["dir"] : "").Replace('/', '\\').Trim();
                    string sub = query.ContainsKey("subdir") ? SafeSubdirName(query["subdir"]) : "";
                    if (string.IsNullOrEmpty(dirRaw) || !Path.IsPathRooted(dirRaw))
                    {
                        SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "请提供有效的本地绝对保存目录" } });
                        return;
                    }
                    string absDir = Path.GetFullPath(dirRaw);
                    string winDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
                    if (!string.IsNullOrEmpty(winDir) && absDir.StartsWith(winDir, StringComparison.OrdinalIgnoreCase))
                    {
                        SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "不允许写入系统目录" } });
                        return;
                    }
                    string finalDir = string.IsNullOrEmpty(sub) ? absDir : Path.Combine(absDir, sub);
                    Directory.CreateDirectory(finalDir);
                    string cleanFile = Path.GetFileName(string.IsNullOrEmpty(fName) ? "kinetic_lyrics.mp4" : fName);
                    fullFile = Path.Combine(finalDir, cleanFile);
                }
                else if (target == "renders")
                {
                    if (string.IsNullOrEmpty(fName)) fName = "kinetic_lyrics_render.mp4";
                    string sub = query.ContainsKey("subdir") ? SafeSubdirName(query["subdir"]) : "";
                    string dir = string.IsNullOrEmpty(sub) ? _rendersDir : Path.Combine(_rendersDir, sub);
                    Directory.CreateDirectory(dir);
                    fullFile = Path.Combine(dir, fName);
                }
                else
                {
                    if (string.IsNullOrEmpty(dRoot) || string.IsNullOrEmpty(dName) || string.IsNullOrEmpty(fName))
                    {
                        SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Missing parameters" } });
                        return;
                    }
                    string resDir = Path.Combine(Path.Combine(dRoot, dName), "Resources");
                    Directory.CreateDirectory(resDir);
                    fullFile = Path.Combine(resDir, fName);
                }
                File.WriteAllBytes(fullFile, body);
                string token = Guid.NewGuid().ToString("N");
                _videoStreams[token] = fullFile;
                if (!string.IsNullOrEmpty(finalFile)) _videoStreamFinal[token] = finalFile;
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "token", token },
                    { "path", (finalFile ?? fullFile).Replace('\\', '/') }
                });
                return;
            }

            if (path == "/api/video-stream/append" && method == "POST")
            {
                string token = query.ContainsKey("token") ? query["token"] : "";
                string fullFile;
                if (string.IsNullOrEmpty(token) || !_videoStreams.TryGetValue(token, out fullFile))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Invalid stream token" } });
                    return;
                }
                using (var fs = new FileStream(fullFile, FileMode.Append, FileAccess.Write, FileShare.None))
                {
                    fs.Write(body, 0, body.Length);
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "written", body.Length } });
                return;
            }

            if (path == "/api/video-stream/finish" && method == "POST")
            {
                string token = query.ContainsKey("token") ? query["token"] : "";
                int prefixLen = 36;
                if (query.ContainsKey("prefixLen")) int.TryParse(query["prefixLen"], out prefixLen);
                string fullFile;
                string finalFile = null;
                if (string.IsNullOrEmpty(token) || !_videoStreams.TryRemove(token, out fullFile))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Invalid stream token" } });
                    return;
                }
                _videoStreamFinal.TryRemove(token, out finalFile);
                using (var fs = new FileStream(fullFile, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                {
                    fs.Seek(0, SeekOrigin.Begin);
                    fs.Write(body, 0, Math.Min(prefixLen, body.Length));
                    fs.Seek(0, SeekOrigin.End);
                    int moovLen = body.Length - prefixLen;
                    if (moovLen > 0) fs.Write(body, prefixLen, moovLen);
                }

                if (!string.IsNullOrEmpty(finalFile) && !string.Equals(finalFile, fullFile, StringComparison.OrdinalIgnoreCase))
                {
                    string bakFile = finalFile + ".kl_bak";
                    Exception lastErr = null;
                    bool swapped = false;
                    for (int attempt = 0; attempt < 3; attempt++)
                    {
                        try
                        {
                            if (File.Exists(finalFile))
                            {
                                File.Copy(finalFile, bakFile, true);
                                File.Delete(finalFile);
                            }
                            File.Move(fullFile, finalFile);
                            swapped = true;
                            break;
                        }
                        catch (IOException ex)
                        {
                            lastErr = ex;
                            Thread.Sleep(90);
                        }
                    }
                    if (!swapped)
                    {
                        try { if (File.Exists(fullFile)) File.Delete(fullFile); } catch { }
                        SendJson(ns, 200, new Dictionary<string, object>
                        {
                            { "ok", false },
                            { "locked", true },
                            { "path", finalFile.Replace('\\', '/') },
                            { "error", "剪映当前正打开此草稿并占用了该视频文件，请先在剪映左上角退回首页，再点一次「无损换源」即可 100% 保留挪动位置与层级完成替换！（" + (lastErr != null ? lastErr.Message : "File in use") + "）" }
                        });
                        return;
                    }
                    var fiSwap = new FileInfo(finalFile);
                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "inPlace", true },
                        { "path", finalFile.Replace('\\', '/') },
                        { "backupPath", File.Exists(bakFile) ? bakFile.Replace('\\', '/') : "" },
                        { "bytes", fiSwap.Length }
                    });
                    return;
                }

                var fi = new FileInfo(fullFile);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "path", fullFile.Replace('\\', '/') },
                    { "bytes", fi.Length }
                });
                return;
            }

            if (path == "/api/video-stream/abort" && method == "POST")
            {
                string abortToken = query.ContainsKey("token") ? query["token"] : "";
                string abortFile;
                string abortFinal = null;
                bool removed = false;
                if (!string.IsNullOrEmpty(abortToken) && _videoStreams.TryRemove(abortToken, out abortFile))
                {
                    _videoStreamFinal.TryRemove(abortToken, out abortFinal);
                    try
                    {
                        if (!string.IsNullOrEmpty(abortFile) && File.Exists(abortFile))
                        {
                            File.Delete(abortFile);
                            removed = true;
                        }
                    }
                    catch { }
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "removed", removed } });
                return;
            }

            if (path == "/api/renders/check-files" && method == "POST")
            {
                var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                var rawPaths = (req != null && req.ContainsKey("paths")) ? req["paths"] as System.Collections.IEnumerable : null;
                var existing = new Dictionary<string, object>();
                if (rawPaths != null)
                {
                    foreach (object pObj in rawPaths)
                    {
                        if (pObj == null) continue;
                        string rawP = pObj.ToString().Trim();
                        if (string.IsNullOrEmpty(rawP)) continue;
                        try
                        {
                            string winP = Path.GetFullPath(rawP.Replace('/', '\\'));
                            if (File.Exists(winP))
                            {
                                long fLen = new FileInfo(winP).Length;
                                if (fLen > 128)
                                {
                                    existing[winP.Replace('\\', '/').ToLowerInvariant()] = fLen;
                                }
                            }
                        }
                        catch { }
                    }
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "existing", existing } });
                return;
            }

            if (path == "/api/renders/copy-cached" && method == "POST")
            {
                var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string srcRaw = req != null && req.ContainsKey("srcPath") && req["srcPath"] != null ? req["srcPath"].ToString().Replace('/', '\\').Trim() : "";
                string copyTarget = req != null && req.ContainsKey("target") && req["target"] != null ? req["target"].ToString().Trim() : "renders";
                string rawDir = req != null && req.ContainsKey("dir") && req["dir"] != null ? req["dir"].ToString().Replace('/', '\\').Trim() : "";
                string rawSub = req != null && req.ContainsKey("subdir") && req["subdir"] != null ? req["subdir"].ToString() : "";
                string rawFile = req != null && req.ContainsKey("fileName") && req["fileName"] != null ? Path.GetFileName(req["fileName"].ToString()) : "";
                string dRoot = req != null && req.ContainsKey("draftRoot") && req["draftRoot"] != null ? req["draftRoot"].ToString().Replace('/', '\\').Trim() : "";
                string dName = req != null && req.ContainsKey("draftName") && req["draftName"] != null ? req["draftName"].ToString().Trim() : "";

                if (string.IsNullOrEmpty(srcRaw) || !File.Exists(srcRaw))
                {
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "error", "Source cached clip not found" } });
                    return;
                }
                string srcFull = Path.GetFullPath(srcRaw);
                string srcExt = Path.GetExtension(srcFull);
                if (!srcExt.Equals(".mp4", StringComparison.OrdinalIgnoreCase) && !srcExt.Equals(".mov", StringComparison.OrdinalIgnoreCase))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Unsupported clip extension" } });
                    return;
                }
                string safeFile = string.IsNullOrWhiteSpace(rawFile) ? Path.GetFileName(srcFull) : Regex.Replace(rawFile, @"[^a-zA-Z0-9\u4e00-\u9fa5_\-\.]", "_");
                if (string.IsNullOrWhiteSpace(safeFile)) safeFile = Path.GetFileName(srcFull);
                string destDir = _rendersDir;
                if (copyTarget == "draft" && !string.IsNullOrEmpty(dRoot) && !string.IsNullOrEmpty(dName))
                {
                    destDir = Path.Combine(Path.Combine(dRoot, dName), "Resources");
                }
                else if (copyTarget == "folder" && !string.IsNullOrEmpty(rawDir) && Path.IsPathRooted(rawDir))
                {
                    string absDir = Path.GetFullPath(rawDir);
                    string winDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
                    if (string.IsNullOrEmpty(winDir) || !absDir.StartsWith(winDir, StringComparison.OrdinalIgnoreCase))
                    {
                        string safeSub = SafeSubdirName(rawSub);
                        destDir = string.IsNullOrEmpty(safeSub) ? absDir : Path.Combine(absDir, safeSub);
                    }
                }
                else
                {
                    string safeSub = SafeSubdirName(rawSub);
                    destDir = string.IsNullOrEmpty(safeSub) ? _rendersDir : Path.Combine(_rendersDir, safeSub);
                }
                Directory.CreateDirectory(destDir);
                string destFull = Path.GetFullPath(Path.Combine(destDir, safeFile));
                if (!string.Equals(srcFull, destFull, StringComparison.OrdinalIgnoreCase))
                {
                    File.Copy(srcFull, destFull, true);
                }
                var copyFi = new FileInfo(destFull);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "copied", !string.Equals(srcFull, destFull, StringComparison.OrdinalIgnoreCase) },
                    { "path", destFull.Replace('\\', '/') },
                    { "bytes", copyFi.Length }
                });
                return;
            }

            if (path == "/api/clip-registry" && method == "GET")
            {
                string regPath = Path.Combine(_rendersDir, "_clip_registry.json");
                string content = "{}";
                lock (_regLock)
                {
                    if (File.Exists(regPath)) content = File.ReadAllText(regPath, _utf8NoBom);
                }
                if (string.IsNullOrWhiteSpace(content)) content = "{}";
                SendRaw(ns, 200, "application/json; charset=utf-8", _utf8NoBom.GetBytes(content));
                return;
            }

            if (path == "/api/clip-registry" && method == "POST")
            {
                string regPath = Path.Combine(_rendersDir, "_clip_registry.json");
                string txt = _utf8NoBom.GetString(body);
                lock (_regLock)
                {
                    Directory.CreateDirectory(_rendersDir);
                    File.WriteAllText(regPath, txt, _utf8NoBom);
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "path", regPath.Replace('\\', '/') } });
                return;
            }

            if (path == "/api/clip-registry/restore-bak" && method == "POST")
            {
                var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                var rawList = (req != null && req.ContainsKey("paths") && req["paths"] is System.Collections.IEnumerable)
                    ? (System.Collections.IEnumerable)req["paths"]
                    : null;
                int restored = 0;
                var lockedFiles = new List<string>();
                if (rawList != null)
                {
                    foreach (object item in rawList)
                    {
                        string p = item != null ? item.ToString().Replace('/', '\\') : "";
                        if (!IsSafeInPlaceTarget(p)) continue;
                        string full = Path.GetFullPath(p);
                        string bak = full + ".kl_bak";
                        if (!File.Exists(bak)) continue;
                        try
                        {
                            File.Copy(bak, full, true);
                            restored++;
                        }
                        catch (IOException)
                        {
                            lockedFiles.Add(Path.GetFileName(full));
                        }
                    }
                }
                if (lockedFiles.Count > 0)
                {
                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "locked", true },
                        { "restored", restored },
                        { "error", "以下文件正被剪映占用，请退回剪映首页后再还原：" + string.Join(", ", lockedFiles) }
                    });
                    return;
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "restored", restored } });
                return;
            }

            if (path == "/api/renders/write-text" && method == "POST")
            {
                var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string rawDir = req != null && req.ContainsKey("dir") && req["dir"] != null ? req["dir"].ToString().Replace('/', '\\').Trim() : "";
                string rawSub = req != null && req.ContainsKey("subdir") && req["subdir"] != null ? req["subdir"].ToString() : "";
                string safeSub = SafeSubdirName(rawSub);
                string rawFile = req != null && req.ContainsKey("fileName") && req["fileName"] != null ? Path.GetFileName(req["fileName"].ToString()) : "00_时间轴摆放清单.txt";
                string safeFile = Regex.Replace(rawFile, @"[^a-zA-Z0-9\u4e00-\u9fa5_\-\.]", "_");
                if (string.IsNullOrWhiteSpace(safeFile)) safeFile = "00_时间轴摆放清单.txt";
                if (!safeFile.EndsWith(".txt", StringComparison.OrdinalIgnoreCase) && !safeFile.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                    safeFile += ".txt";
                string content = req != null && req.ContainsKey("content") && req["content"] != null ? req["content"].ToString() : "";
                string baseDir = _rendersDir;
                if (!string.IsNullOrEmpty(rawDir) && Path.IsPathRooted(rawDir))
                {
                    string absDir = Path.GetFullPath(rawDir);
                    string winDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
                    if (string.IsNullOrEmpty(winDir) || !absDir.StartsWith(winDir, StringComparison.OrdinalIgnoreCase))
                        baseDir = absDir;
                }
                string targetDir = string.IsNullOrEmpty(safeSub) ? baseDir : Path.Combine(baseDir, safeSub);
                Directory.CreateDirectory(targetDir);
                string fullPath = Path.Combine(targetDir, safeFile);
                File.WriteAllText(fullPath, content, _utf8NoBom);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "path", fullPath.Replace('\\', '/') },
                    { "folder", targetDir.Replace('\\', '/') }
                });
                return;
            }

            if (path == "/api/renders/list" && method == "GET")
            {
                Directory.CreateDirectory(_rendersDir);
                var linkedByPath = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                var lyricByPath = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                string regPath = Path.Combine(_rendersDir, "_clip_registry.json");
                if (File.Exists(regPath))
                {
                    try
                    {
                        var regRoot = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(regPath, _utf8NoBom));
                        if (regRoot != null)
                        {
                            foreach (var pkv in regRoot)
                            {
                                var proj = pkv.Value as Dictionary<string, object>;
                                if (proj == null) continue;
                                string dName = proj.ContainsKey("draftName") && proj["draftName"] != null ? proj["draftName"].ToString().Trim() : pkv.Key;
                                var clipsObj = proj.ContainsKey("clips") ? proj["clips"] as Dictionary<string, object> : null;
                                if (clipsObj == null) continue;
                                foreach (var ckv in clipsObj)
                                {
                                    var cObj = ckv.Value as Dictionary<string, object>;
                                    if (cObj == null) continue;
                                    string cp = cObj.ContainsKey("path") && cObj["path"] != null ? cObj["path"].ToString() : (cObj.ContainsKey("winPath") && cObj["winPath"] != null ? cObj["winPath"].ToString() : "");
                                    if (string.IsNullOrEmpty(cp)) continue;
                                    string norm = cp.Replace('\\', '/').ToLowerInvariant();
                                    List<string> dl;
                                    if (!linkedByPath.TryGetValue(norm, out dl))
                                    {
                                        dl = new List<string>();
                                        linkedByPath[norm] = dl;
                                    }
                                    if (!string.IsNullOrEmpty(dName) && !dl.Contains(dName)) dl.Add(dName);
                                    if (!lyricByPath.ContainsKey(norm) && cObj.ContainsKey("text") && cObj["text"] != null)
                                    {
                                        string txt = cObj["text"].ToString().Trim();
                                        if (!string.IsNullOrEmpty(txt)) lyricByPath[norm] = txt;
                                    }
                                }
                            }
                        }
                    }
                    catch { }
                }

                var groups = new List<object>();
                var looseFiles = new List<object>();
                int totalFiles = 0;
                long totalBytes = 0;

                var dirs = new List<DirectoryInfo>();
                foreach (string d in Directory.GetDirectories(_rendersDir)) dirs.Add(new DirectoryInfo(d));
                dirs.Sort((a, b) => b.LastWriteTime.CompareTo(a.LastWriteTime));

                foreach (var di in dirs)
                {
                    var fList = new List<object>();
                    long gBytes = 0;
                    long movBytes = 0;
                    long mp4Bytes = 0;
                    int movCount = 0;
                    int mp4Count = 0;
                    var gLinked = new List<string>();
                    DateTime latestWrite = di.LastWriteTime;

                    var fInfos = new List<FileInfo>(di.GetFiles("*", SearchOption.TopDirectoryOnly));
                    fInfos.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase));
                    foreach (var fi in fInfos)
                    {
                        if (fi.Name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase)) continue;
                        if (fi.LastWriteTime > latestWrite) latestWrite = fi.LastWriteTime;
                        string norm = fi.FullName.Replace('\\', '/').ToLowerInvariant();
                        List<string> fDrafts;
                        bool inReg = linkedByPath.TryGetValue(norm, out fDrafts) && fDrafts.Count > 0;
                        if (inReg)
                        {
                            foreach (string dn in fDrafts) { if (!gLinked.Contains(dn)) gLinked.Add(dn); }
                        }
                        string ext = fi.Extension.ToLowerInvariant();
                        if (ext == ".mov") { movCount++; movBytes += fi.Length; }
                        else if (ext == ".mp4") { mp4Count++; mp4Bytes += fi.Length; }
                        gBytes += fi.Length;
                        totalFiles++;
                        totalBytes += fi.Length;
                        string lyricTxt = "";
                        lyricByPath.TryGetValue(norm, out lyricTxt);
                        fList.Add(new Dictionary<string, object>
                        {
                            { "name", fi.Name },
                            { "relPath", di.Name + "/" + fi.Name },
                            { "ext", ext },
                            { "bytes", fi.Length },
                            { "lastModified", fi.LastWriteTime.ToString("MM-dd HH:mm") },
                            { "inRegistry", inReg },
                            { "linkedDrafts", inReg ? (object)fDrafts.ToArray() : (object)new string[0] },
                            { "lyricText", lyricTxt ?? "" }
                        });
                    }
                    groups.Add(new Dictionary<string, object>
                    {
                        { "name", di.Name },
                        { "relPath", di.Name },
                        { "fullPath", di.FullName.Replace('\\', '/') },
                        { "fileCount", fList.Count },
                        { "totalBytes", gBytes },
                        { "movCount", movCount },
                        { "movBytes", movBytes },
                        { "mp4Count", mp4Count },
                        { "mp4Bytes", mp4Bytes },
                        { "lastModified", latestWrite.ToString("MM-dd HH:mm") },
                        { "linkedDrafts", gLinked.ToArray() },
                        { "files", fList }
                    });
                }

                var rootFiles = new List<FileInfo>(new DirectoryInfo(_rendersDir).GetFiles("*", SearchOption.TopDirectoryOnly));
                rootFiles.Sort((a, b) => b.LastWriteTime.CompareTo(a.LastWriteTime));
                foreach (var fi in rootFiles)
                {
                    if (fi.Name.Equals("_clip_registry.json", StringComparison.OrdinalIgnoreCase)) continue;
                    if (fi.Name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase)) continue;
                    string norm = fi.FullName.Replace('\\', '/').ToLowerInvariant();
                    List<string> fDrafts;
                    bool inReg = linkedByPath.TryGetValue(norm, out fDrafts) && fDrafts.Count > 0;
                    totalFiles++;
                    totalBytes += fi.Length;
                    string lyricTxt = "";
                    lyricByPath.TryGetValue(norm, out lyricTxt);
                    looseFiles.Add(new Dictionary<string, object>
                    {
                        { "name", fi.Name },
                        { "relPath", fi.Name },
                        { "ext", fi.Extension.ToLowerInvariant() },
                        { "bytes", fi.Length },
                        { "lastModified", fi.LastWriteTime.ToString("MM-dd HH:mm") },
                        { "inRegistry", inReg },
                        { "linkedDrafts", inReg ? (object)fDrafts.ToArray() : (object)new string[0] },
                        { "lyricText", lyricTxt ?? "" }
                    });
                }

                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "rendersDir", _rendersDir.Replace('\\', '/') },
                    { "totalFiles", totalFiles },
                    { "totalBytes", totalBytes },
                    { "groups", groups },
                    { "looseFiles", looseFiles }
                });
                return;
            }

            if (path == "/api/renders/delete" && method == "POST")
            {
                var req = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                var rawList = (req != null && req.ContainsKey("relPaths")) ? req["relPaths"] as System.Collections.IEnumerable : null;
                string rendersRoot = Path.GetFullPath(_rendersDir).TrimEnd('\\') + "\\";
                int deletedCount = 0;
                long freedBytes = 0;
                var lockedFiles = new List<string>();

                if (rawList != null)
                {
                    foreach (object item in rawList)
                    {
                        if (item == null) continue;
                        string delRel = item.ToString().Replace('/', '\\').Trim().TrimStart('\\');
                        if (string.IsNullOrEmpty(delRel)) continue;
                        if (delRel.Equals("_clip_registry.json", StringComparison.OrdinalIgnoreCase)) continue;
                        string full = Path.GetFullPath(Path.Combine(_rendersDir, delRel));
                        if (!full.StartsWith(rendersRoot, StringComparison.OrdinalIgnoreCase)) continue;

                        try
                        {
                            if (File.Exists(full))
                            {
                                long sz = new FileInfo(full).Length;
                                File.Delete(full);
                                deletedCount++;
                                freedBytes += sz;
                                // Remove empty parent subfolder if all its files are now deleted
                                string parentDir = Path.GetDirectoryName(full);
                                if (!string.IsNullOrEmpty(parentDir)
                                    && parentDir.StartsWith(rendersRoot, StringComparison.OrdinalIgnoreCase)
                                    && Directory.Exists(parentDir)
                                    && Directory.GetFileSystemEntries(parentDir).Length == 0)
                                {
                                    try { Directory.Delete(parentDir, false); } catch { }
                                }
                            }
                            else if (Directory.Exists(full))
                            {
                                long dirBytes = 0;
                                int dirFiles = 0;
                                foreach (string f in Directory.GetFiles(full, "*", SearchOption.AllDirectories))
                                {
                                    try { dirBytes += new FileInfo(f).Length; dirFiles++; } catch { }
                                }
                                Directory.Delete(full, true);
                                deletedCount += Math.Max(1, dirFiles);
                                freedBytes += dirBytes;
                            }
                        }
                        catch
                        {
                            lockedFiles.Add(delRel.Replace('\\', '/'));
                        }
                    }
                }

                // Prune deleted paths from _clip_registry.json so lossless-swap registry stays spotless
                string regPath = Path.Combine(_rendersDir, "_clip_registry.json");
                if (deletedCount > 0 && File.Exists(regPath))
                {
                    try
                    {
                        var regRoot = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(regPath, _utf8NoBom));
                        if (regRoot != null)
                        {
                            var emptyProjs = new List<string>();
                            foreach (var pkv in regRoot)
                            {
                                var proj = pkv.Value as Dictionary<string, object>;
                                if (proj == null) continue;
                                var clipsObj = proj.ContainsKey("clips") ? proj["clips"] as Dictionary<string, object> : null;
                                if (clipsObj == null) continue;
                                var deadKeys = new List<string>();
                                foreach (var ckv in clipsObj)
                                {
                                    var cObj = ckv.Value as Dictionary<string, object>;
                                    if (cObj == null) continue;
                                    string cp = cObj.ContainsKey("winPath") && cObj["winPath"] != null ? cObj["winPath"].ToString() : (cObj.ContainsKey("path") && cObj["path"] != null ? cObj["path"].ToString() : "");
                                    if (!string.IsNullOrEmpty(cp))
                                    {
                                        string cpFull = Path.GetFullPath(cp.Replace('/', '\\'));
                                        if (cpFull.StartsWith(rendersRoot, StringComparison.OrdinalIgnoreCase) && !File.Exists(cpFull))
                                        {
                                            deadKeys.Add(ckv.Key);
                                        }
                                    }
                                }
                                foreach (string dk in deadKeys) clipsObj.Remove(dk);
                                if (clipsObj.Count == 0) emptyProjs.Add(pkv.Key);
                            }
                            foreach (string ep in emptyProjs) regRoot.Remove(ep);
                            File.WriteAllText(regPath, _json.Serialize(regRoot), _utf8NoBom);
                        }
                    }
                    catch { }
                }

                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "deletedCount", deletedCount },
                    { "freedBytes", freedBytes },
                    { "lockedFiles", lockedFiles.ToArray() }
                });
                return;
            }

            if (path == "/api/save-resource" && method == "POST")
            {
                string dRoot = (query.ContainsKey("root") ? query["root"] : "").Replace('/', '\\');
                string dName = query.ContainsKey("draft") ? query["draft"] : "";
                string fName = query.ContainsKey("file") ? query["file"] : "";
                string resDir = Path.Combine(Path.Combine(dRoot, dName), "Resources");
                Directory.CreateDirectory(resDir);
                string fullFile = Path.Combine(resDir, fName);
                File.WriteAllBytes(fullFile, body);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "path", fullFile.Replace('\\', '/') },
                    { "bytes", body.Length }
                });
                return;
            }

            if (path == "/api/export-draft" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string dRoot = obj.ContainsKey("draftRoot") && obj["draftRoot"] != null ? obj["draftRoot"].ToString().Replace('/', '\\') : "";
                string dName = obj.ContainsKey("draftName") && obj["draftName"] != null ? obj["draftName"].ToString() : "";
                if (string.IsNullOrEmpty(dRoot) || string.IsNullOrEmpty(dName))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "请指定有效的草稿根目录与草稿名称" } });
                    return;
                }
                string draftFolder = Path.Combine(dRoot, dName);
                string resDir = Path.Combine(draftFolder, "Resources");
                Directory.CreateDirectory(draftFolder);
                Directory.CreateDirectory(resDir);

                // Write tiny 16x16 black-matte anchor PNG so Jianying 12.0.0 Main Track (tracks[0]) is always
                // continuously occupied from 00:00.00 and never promotes/adsorbs sparse per-line PiP lyric tracks!
                string anchorPath = Path.Combine(resDir, "_kl_main_anchor.png");
                if (!File.Exists(anchorPath))
                {
                    byte[] anchorPng = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAzSURBVDhPpcihEQAwEASh67/pTwGrmAgM23afEiqhEiqhEiqhEiqhEiqhEiqhEiqhEuQBm8z/Adxo4dwAAAAASUVORK5CYII=");
                    File.WriteAllBytes(anchorPath, anchorPng);
                }

                var files = obj["files"] as Dictionary<string, object>;
                if (files != null)
                {
                    foreach (var kv in files)
                    {
                        string target = Path.Combine(draftFolder, kv.Key);
                        File.WriteAllText(target, kv.Value != null ? kv.Value.ToString() : "", _utf8NoBom);
                    }
                }
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "folder", draftFolder.Replace('\\', '/') }
                });
                return;
            }

            if (path == "/api/open-folder" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string folder = obj != null && obj.ContainsKey("path") && obj["path"] != null ? obj["path"].ToString().Replace('/', '\\') : "";
                if (!string.IsNullOrEmpty(folder) && Directory.Exists(folder))
                {
                    Process.Start("explorer.exe", "\"" + folder + "\"");
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                }
                else
                {
                    SendJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "目录不存在" } });
                }
                return;
            }

            // ---- AI Director: Blueprints Library, Custom Presets Library, Rhythm Brief Saver & Gemini 4 Proxy ----
            if (path == "/api/blueprints" && method == "GET")
            {
                Directory.CreateDirectory(_blueprintsDir);
                var items = new List<Dictionary<string, object>>();
                foreach (string f in Directory.GetFiles(_blueprintsDir, "*.json"))
                {
                    var fi = new FileInfo(f);
                    string summary = "";
                    string title = Path.GetFileNameWithoutExtension(f);
                    int lineCount = 0;
                    string fontPack = "";
                    string accentColor = "#ff4d6d";
                    string camera = "";
                    string motif = "";
                    string layout = "";
                    string transition = "";
                    string ratio = "";
                    try
                    {
                        var parsed = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(f, _utf8NoBom));
                        if (parsed != null)
                        {
                            if (parsed.ContainsKey("songTitle") && parsed["songTitle"] != null && !string.IsNullOrEmpty(parsed["songTitle"].ToString()))
                                title = parsed["songTitle"].ToString();
                            if (parsed.ContainsKey("directorSummary") && parsed["directorSummary"] != null)
                                summary = parsed["directorSummary"].ToString();
                            if (parsed.ContainsKey("lineDirectives") && parsed["lineDirectives"] is System.Collections.ICollection)
                                lineCount = ((System.Collections.ICollection)parsed["lineDirectives"]).Count;
                            else if (parsed.ContainsKey("lines") && parsed["lines"] is System.Collections.ICollection)
                                lineCount = ((System.Collections.ICollection)parsed["lines"]).Count;
                            Dictionary<string, object> gs = null;
                            if (parsed.ContainsKey("global") && parsed["global"] is Dictionary<string, object>)
                                gs = (Dictionary<string, object>)parsed["global"];
                            else if (parsed.ContainsKey("globalStyle") && parsed["globalStyle"] is Dictionary<string, object>)
                                gs = (Dictionary<string, object>)parsed["globalStyle"];
                            if (gs != null)
                            {
                                if (gs.ContainsKey("fontPack") && gs["fontPack"] != null) fontPack = gs["fontPack"].ToString();
                                if (gs.ContainsKey("accentColor") && gs["accentColor"] != null) accentColor = gs["accentColor"].ToString();
                                if (gs.ContainsKey("camera") && gs["camera"] != null) camera = gs["camera"].ToString();
                                if (gs.ContainsKey("layout") && gs["layout"] != null) layout = gs["layout"].ToString();
                                if (gs.ContainsKey("transition") && gs["transition"] != null) transition = gs["transition"].ToString();
                                if (gs.ContainsKey("width") && gs.ContainsKey("height") && gs["width"] != null && gs["height"] != null)
                                    ratio = gs["width"].ToString() + "x" + gs["height"].ToString();
                                if (gs.ContainsKey("customVisual") && gs["customVisual"] is Dictionary<string, object>)
                                {
                                    var cv = (Dictionary<string, object>)gs["customVisual"];
                                    if (cv.ContainsKey("motif") && cv["motif"] != null) motif = cv["motif"].ToString();
                                }
                            }
                        }
                    }
                    catch { }
                    items.Add(new Dictionary<string, object>
                    {
                        { "file", fi.Name },
                        { "title", title },
                        { "summary", summary },
                        { "modified", fi.LastWriteTime.ToString("yyyy-MM-dd HH:mm") },
                        { "lineCount", lineCount },
                        { "fontPack", fontPack },
                        { "accentColor", accentColor },
                        { "camera", camera },
                        { "motif", motif },
                        { "layout", layout },
                        { "transition", transition },
                        { "ratio", ratio }
                    });
                }
                items.Sort((a, b) => string.Compare(b["modified"].ToString(), a["modified"].ToString(), StringComparison.Ordinal));
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "dir", _blueprintsDir.Replace('\\', '/') },
                    { "items", items }
                });
                return;
            }

            if (path == "/api/blueprints/load" && method == "GET")
            {
                string fname = query.ContainsKey("file") ? Path.GetFileName(query["file"]) : "";
                string full = Path.Combine(_blueprintsDir, fname);
                if (string.IsNullOrEmpty(fname) || !File.Exists(full))
                {
                    SendJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "蓝图文件不存在" } });
                    return;
                }
                SendRaw(ns, 200, "application/json; charset=utf-8", File.ReadAllBytes(full));
                return;
            }

            if (path == "/api/blueprints/save" && method == "POST")
            {
                Directory.CreateDirectory(_blueprintsDir);
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string rawName = obj != null && obj.ContainsKey("fileName") && obj["fileName"] != null ? obj["fileName"].ToString() : "director_blueprint.json";
                string safeName = Regex.Replace(Path.GetFileName(rawName), @"[^a-zA-Z0-9\u4e00-\u9fa5_\-\.]", "_");
                if (!safeName.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) safeName += ".json";
                string content = obj != null && obj.ContainsKey("content") && obj["content"] != null ? obj["content"].ToString() : "{}";
                string full = Path.Combine(_blueprintsDir, safeName);
                File.WriteAllText(full, content, _utf8NoBom);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "file", safeName },
                    { "path", full.Replace('\\', '/') }
                });
                return;
            }

            if (path == "/api/blueprints/delete" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string fname = obj != null && obj.ContainsKey("fileName") && obj["fileName"] != null ? Path.GetFileName(obj["fileName"].ToString()) : "";
                if (string.IsNullOrEmpty(fname) || !fname.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "无效的蓝图文件名" } });
                    return;
                }
                string full = Path.Combine(_blueprintsDir, fname);
                if (!File.Exists(full))
                {
                    SendJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "蓝图文件不存在" } });
                    return;
                }
                File.Delete(full);
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "file", fname } });
                return;
            }

            if (path == "/api/blueprints/rename" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string fname = obj != null && obj.ContainsKey("fileName") && obj["fileName"] != null ? Path.GetFileName(obj["fileName"].ToString()) : "";
                string newTitle = obj != null && obj.ContainsKey("newTitle") && obj["newTitle"] != null ? obj["newTitle"].ToString().Trim() : "";
                if (string.IsNullOrEmpty(fname) || string.IsNullOrEmpty(newTitle))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "请提供蓝图文件名与新名称" } });
                    return;
                }
                string full = Path.Combine(_blueprintsDir, fname);
                if (!File.Exists(full))
                {
                    SendJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "蓝图文件不存在" } });
                    return;
                }
                var parsed = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(full, _utf8NoBom));
                if (parsed == null) parsed = new Dictionary<string, object>();
                parsed["songTitle"] = newTitle;
                if (obj.ContainsKey("newSummary") && obj["newSummary"] != null)
                    parsed["directorSummary"] = obj["newSummary"].ToString().Trim();
                File.WriteAllText(full, _json.Serialize(parsed), _utf8NoBom);
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "file", fname }, { "title", newTitle } });
                return;
            }

            if (path == "/api/custom-library" && method == "GET")
            {
                string libPath = Path.Combine(_presetsDir, "custom_library.json");
                string content = "{\"layouts\":[],\"effects\":[],\"cameras\":[],\"fontPacks\":[],\"stylePresets\":[]}";
                lock (_libLock)
                {
                    Directory.CreateDirectory(_presetsDir);
                    if (File.Exists(libPath))
                    {
                        string raw = File.ReadAllText(libPath, _utf8NoBom);
                        if (!string.IsNullOrWhiteSpace(raw)) content = raw;
                    }
                }
                SendRaw(ns, 200, "application/json; charset=utf-8", _utf8NoBom.GetBytes(content));
                return;
            }

            if (path == "/api/custom-library" && method == "POST")
            {
                string libPath = Path.Combine(_presetsDir, "custom_library.json");
                string txt = _utf8NoBom.GetString(body);
                if (string.IsNullOrWhiteSpace(txt)) txt = "{\"layouts\":[],\"effects\":[],\"cameras\":[],\"fontPacks\":[],\"stylePresets\":[]}";
                lock (_libLock)
                {
                    Directory.CreateDirectory(_presetsDir);
                    File.WriteAllText(libPath, txt, _utf8NoBom);
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "path", libPath.Replace('\\', '/') } });
                return;
            }

            if (path == "/api/history" && method == "GET")
            {
                string histPath = Path.Combine(_presetsDir, "history.json");
                string content = "{\"items\":[]}";
                lock (_libLock)
                {
                    Directory.CreateDirectory(_presetsDir);
                    if (File.Exists(histPath))
                    {
                        string raw = File.ReadAllText(histPath, _utf8NoBom);
                        if (!string.IsNullOrWhiteSpace(raw)) content = raw;
                    }
                }
                SendRaw(ns, 200, "application/json; charset=utf-8", _utf8NoBom.GetBytes(content));
                return;
            }

            if (path == "/api/history" && method == "POST")
            {
                string histPath = Path.Combine(_presetsDir, "history.json");
                string txt = _utf8NoBom.GetString(body);
                if (string.IsNullOrWhiteSpace(txt)) txt = "{\"items\":[]}";
                lock (_libLock)
                {
                    Directory.CreateDirectory(_presetsDir);
                    File.WriteAllText(histPath, txt, _utf8NoBom);
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "path", histPath.Replace('\\', '/') } });
                return;
            }

            if (path == "/api/save-rhythm-brief" && method == "POST")
            {
                Directory.CreateDirectory(_briefsDir);
                string text = _utf8NoBom.GetString(body);
                string latestPath = Path.Combine(_briefsDir, "latest_rhythm_brief.json");
                File.WriteAllText(latestPath, text, _utf8NoBom);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "path", latestPath.Replace('\\', '/') },
                    { "blueprintsDir", _blueprintsDir.Replace('\\', '/') }
                });
                return;
            }

            // ---- System Installed Windows Fonts Enumeration (for Custom Typography) ----
            if (path == "/api/system-fonts" && method == "GET")
            {
                var fonts = new List<Dictionary<string, object>>();
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    using (var ifc = new InstalledFontCollection())
                    {
                        foreach (FontFamily fam in ifc.Families)
                        {
                            string enName = fam.Name ?? "";
                            if (string.IsNullOrWhiteSpace(enName) || enName.StartsWith("@")) continue;
                            if (!seen.Add(enName)) continue;
                            string zhName = enName;
                            try { zhName = fam.GetName(2052); } catch { zhName = enName; }
                            if (string.IsNullOrWhiteSpace(zhName)) zhName = enName;
                            bool hasCjk = Regex.IsMatch(zhName, @"[\u4e00-\u9fa5]") ||
                                Regex.IsMatch(enName, @"(YaHei|SimSun|SimHei|KaiTi|FangSong|Song|Hei|Kai|DengXian|YouYuan|Ming|Source Han|Noto Sans CJK|Noto Serif CJK|PingFang|Alibaba|ZCOOL|FZ|HY|ST)", RegexOptions.IgnoreCase);
                            fonts.Add(new Dictionary<string, object>
                            {
                                { "family", enName },
                                { "label", zhName != enName ? (zhName + " (" + enName + ")") : enName },
                                { "zhName", zhName },
                                { "isCjk", hasCjk }
                            });
                        }
                    }
                }
                catch { }
                fonts.Sort((a, b) =>
                {
                    int ca = (bool)a["isCjk"] ? 0 : 1;
                    int cb = (bool)b["isCjk"] ? 0 : 1;
                    if (ca != cb) return ca - cb;
                    return string.Compare(a["label"].ToString(), b["label"].ToString(), StringComparison.OrdinalIgnoreCase);
                });
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "count", fonts.Count },
                    { "fonts", fonts }
                });
                return;
            }

            // ---- Conversational Co-Director Live Session Bridge (chat/session.json) ----
            if (path == "/api/chat/session" && method == "GET")
            {
                Directory.CreateDirectory(_chatDir);
                string sessFile = Path.Combine(_chatDir, "session.json");
                lock (_chatLock)
                {
                    if (!File.Exists(sessFile))
                    {
                        SendJson(ns, 200, new Dictionary<string, object>
                        {
                            { "ok", true },
                            { "path", sessFile.Replace('\\', '/') },
                            { "updatedAt", 0 },
                            { "messages", new List<object>() }
                        });
                        return;
                    }
                    string raw = File.ReadAllText(sessFile, _utf8NoBom);
                    SendRaw(ns, 200, "application/json; charset=utf-8", _utf8NoBom.GetBytes(raw));
                }
                return;
            }

            if (path == "/api/chat/session" && method == "POST")
            {
                Directory.CreateDirectory(_chatDir);
                string sessFile = Path.Combine(_chatDir, "session.json");
                string text = _utf8NoBom.GetString(body);
                lock (_chatLock)
                {
                    File.WriteAllText(sessFile, text, _utf8NoBom);
                }
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "path", sessFile.Replace('\\', '/') }
                });
                return;
            }

            if (path == "/api/chat/reset" && method == "POST")
            {
                Directory.CreateDirectory(_chatDir);
                string sessFile = Path.Combine(_chatDir, "session.json");
                lock (_chatLock)
                {
                    if (File.Exists(sessFile)) File.Delete(sessFile);
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                return;
            }

            // ---- Floating Always-On-Top Companion Overlay Window Control ----
            if (path == "/api/window/topmost" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                bool enabled = obj != null && obj.ContainsKey("enabled") && Convert.ToBoolean(obj["enabled"]);
                bool dockRight = obj != null && obj.ContainsKey("dockRight") && Convert.ToBoolean(obj["dockRight"]);
                bool expand = obj != null && obj.ContainsKey("expand") && Convert.ToBoolean(obj["expand"]);
                bool ok = SetStudioWindowTopMost(enabled, dockRight, expand);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", ok },
                    { "topMost", enabled }
                });
                return;
            }

            // ---- Local Lyrics / Media Loader for Real-Time MCP Commands ----
            if (path == "/api/local-text" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string pStr = obj != null && obj.ContainsKey("path") && obj["path"] != null ? obj["path"].ToString().Replace('/', '\\') : "";
                string ext = Path.GetExtension(pStr).ToLowerInvariant();
                if (string.IsNullOrEmpty(pStr) || !File.Exists(pStr) || (ext != ".lrc" && ext != ".srt" && ext != ".txt"))
                {
                    SendJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "找不到有效的 .lrc/.srt/.txt 文件" } });
                    return;
                }
                string txt = File.ReadAllText(pStr, Encoding.UTF8);
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "name", Path.GetFileName(pStr) },
                    { "path", pStr.Replace('\\', '/') },
                    { "text", txt }
                });
                return;
            }

            if (path == "/api/allow-media" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string pStr = obj != null && obj.ContainsKey("path") && obj["path"] != null ? obj["path"].ToString().Replace('/', '\\') : "";
                string ext = Path.GetExtension(pStr).ToLowerInvariant();
                var okExts = new HashSet<string> { ".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".mp4", ".mov", ".webm", ".mkv" };
                if (string.IsNullOrEmpty(pStr) || !File.Exists(pStr) || !okExts.Contains(ext))
                {
                    SendJson(ns, 404, new Dictionary<string, object> { { "ok", false }, { "error", "找不到有效的本地音视频文件" } });
                    return;
                }
                _allowedMedia[pStr] = true;
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "name", Path.GetFileName(pStr) },
                    { "path", pStr.Replace('\\', '/') }
                });
                return;
            }

            // ---- Save Dragged Audio/Video File into uploads/ so Jianying Draft & MCP Get Real Disk Path ----
            if (path == "/api/check-upload" && method == "GET")
            {
                string chkName = query.ContainsKey("file") ? Path.GetFileName(query["file"]) : "";
                string safeChk = Regex.Replace(chkName, @"[^a-zA-Z0-9\u4e00-\u9fa5_\-\.\s\(\)\[\]]", "_").Trim();
                long expectSize = 0;
                if (query.ContainsKey("size")) long.TryParse(query["size"], out expectSize);
                if (!string.IsNullOrEmpty(safeChk))
                {
                    string chkPath = Path.Combine(_uploadsDir, safeChk);
                    if (File.Exists(chkPath))
                    {
                        long curSz = new FileInfo(chkPath).Length;
                        if (expectSize <= 0 || curSz == expectSize)
                        {
                            _allowedMedia[chkPath] = true;
                            SendJson(ns, 200, new Dictionary<string, object>
                            {
                                { "ok", true },
                                { "exists", true },
                                { "name", safeChk },
                                { "path", chkPath.Replace('\\', '/') },
                                { "size", curSz }
                            });
                            return;
                        }
                    }
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "exists", false } });
                return;
            }

            if (path == "/api/save-upload" && method == "POST")
            {
                string rawName = query.ContainsKey("file") ? Path.GetFileName(query["file"]) : "dropped_media.mp3";
                string safeName = Regex.Replace(rawName, @"[^a-zA-Z0-9\u4e00-\u9fa5_\-\.\s\(\)\[\]]", "_").Trim();
                if (string.IsNullOrEmpty(safeName)) safeName = "dropped_media.mp3";
                Directory.CreateDirectory(_uploadsDir);
                string fullPath = Path.Combine(_uploadsDir, safeName);
                File.WriteAllBytes(fullPath, body);
                _allowedMedia[fullPath] = true;
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "name", safeName },
                    { "path", fullPath.Replace('\\', '/') },
                    { "size", body.Length }
                });
                return;
            }

            // ---- Online Synced Lyrics Lookup Proxy (LRCLIB — Zero API Key) ----
            if (path == "/api/lyrics-search" && method == "GET")
            {
                string q = query.ContainsKey("q") ? query["q"] : "";
                string track = query.ContainsKey("track") ? query["track"] : "";
                string artist = query.ContainsKey("artist") ? query["artist"] : "";
                double targetDur = 0;
                if (query.ContainsKey("duration")) double.TryParse(query["duration"], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out targetDur);

                var qParts = new List<string>();
                if (!string.IsNullOrWhiteSpace(track))
                {
                    qParts.Add("track_name=" + Uri.EscapeDataString(track.Trim()));
                    if (!string.IsNullOrWhiteSpace(artist)) qParts.Add("artist_name=" + Uri.EscapeDataString(artist.Trim()));
                }
                else if (!string.IsNullOrWhiteSpace(q))
                {
                    qParts.Add("q=" + Uri.EscapeDataString(q.Trim()));
                }
                else
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "缺少搜索关键词" } });
                    return;
                }

                string url = "https://lrclib.net/api/search?" + string.Join("&", qParts.ToArray());
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.Method = "GET";
                    req.UserAgent = "KineticLyricsStudio/2.0 (Jianying Pro Companion)";
                    req.Timeout = 10000;
                    req.ReadWriteTimeout = 10000;
                    string rawJson;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var sr = new StreamReader(resp.GetResponseStream(), _utf8NoBom))
                    {
                        rawJson = sr.ReadToEnd();
                    }
                    var arr = _json.Deserialize<object[]>(rawJson);
                    var items = new List<Dictionary<string, object>>();
                    if (arr != null)
                    {
                        foreach (var el in arr)
                        {
                            var d = el as Dictionary<string, object>;
                            if (d == null) continue;
                            string synced = d.ContainsKey("syncedLyrics") && d["syncedLyrics"] != null ? d["syncedLyrics"].ToString() : "";
                            string plain = d.ContainsKey("plainLyrics") && d["plainLyrics"] != null ? d["plainLyrics"].ToString() : "";
                            if (string.IsNullOrWhiteSpace(synced) && string.IsNullOrWhiteSpace(plain)) continue;
                            double dur = 0;
                            if (d.ContainsKey("duration") && d["duration"] != null) double.TryParse(d["duration"].ToString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out dur);
                            double durDiff = (targetDur > 1 && dur > 1) ? Math.Abs(dur - targetDur) : 9999.0;
                            items.Add(new Dictionary<string, object>
                            {
                                { "id", d.ContainsKey("id") ? d["id"] : 0 },
                                { "trackName", d.ContainsKey("trackName") && d["trackName"] != null ? d["trackName"].ToString() : "" },
                                { "artistName", d.ContainsKey("artistName") && d["artistName"] != null ? d["artistName"].ToString() : "" },
                                { "albumName", d.ContainsKey("albumName") && d["albumName"] != null ? d["albumName"].ToString() : "" },
                                { "duration", dur },
                                { "durDiff", Math.Round(durDiff, 2) },
                                { "hasSynced", !string.IsNullOrWhiteSpace(synced) },
                                { "syncedLyrics", synced },
                                { "plainLyrics", plain }
                            });
                        }
                    }
                    // Sort: synced first, then closest duration match
                    items.Sort((a, b) =>
                    {
                        int sa = (bool)a["hasSynced"] ? 0 : 1;
                        int sb = (bool)b["hasSynced"] ? 0 : 1;
                        if (sa != sb) return sa - sb;
                        return Convert.ToDouble(a["durDiff"]).CompareTo(Convert.ToDouble(b["durDiff"]));
                    });
                    if (items.Count > 12) items = items.GetRange(0, 12);
                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "count", items.Count },
                        { "items", items }
                    });
                }
                catch (Exception ex)
                {
                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "count", 0 },
                        { "items", new List<object>() },
                        { "error", ex.Message }
                    });
                }
                return;
            }

            // ---- Local Offline Neural Vocal Separation + CTC Forced Alignment Sidecar (/api/ai-align/*) ----
            if (path == "/api/ai-align/status" && method == "GET")
            {
                SendJson(ns, 200, GetAiAlignStatus());
                return;
            }

            if (path == "/api/ai-align/start" && method == "POST")
            {
                try
                {
                    var st = GetAiAlignStatus();
                    if (!(bool)st["ready"])
                    {
                        SendJson(ns, 200, new Dictionary<string, object>
                        {
                            { "ok", false },
                            { "error", "未检测到离线本地模型包（请确认程序目录 models/ 下包含 aligner 与 sensevoice 模型）" },
                            { "status", st }
                        });
                        return;
                    }

                    var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                    string rawAudio = obj != null && obj.ContainsKey("audioPath") && obj["audioPath"] != null ? obj["audioPath"].ToString().Trim() : "";
                    bool useVocalSep = obj == null || !obj.ContainsKey("useVocalSep") || Convert.ToBoolean(obj["useVocalSep"]);
                    object linesObj = (obj != null && obj.ContainsKey("lines")) ? obj["lines"] : null;

                    string audioFull = rawAudio.Replace('/', '\\');
                    if (!string.IsNullOrEmpty(audioFull) && !File.Exists(audioFull))
                    {
                        string inUploads = Path.Combine(_uploadsDir, Path.GetFileName(audioFull));
                        if (File.Exists(inUploads)) audioFull = inUploads;
                    }
                    if (string.IsNullOrEmpty(audioFull) || !File.Exists(audioFull))
                    {
                        SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "error", "找不到原曲本地音频文件，请先拖入或载入歌曲音频" } });
                        return;
                    }
                    if (linesObj == null)
                    {
                        SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "error", "当前没有可对齐的歌词行" } });
                        return;
                    }

                    CancelAllRunningAlignJobs();

                    string jobId = "aln_" + Guid.NewGuid().ToString("N").Substring(0, 12);
                    string tmpDir = Path.Combine(_modelsDir, ".tmp");
                    Directory.CreateDirectory(tmpDir);
                    string reqPath = Path.Combine(tmpDir, jobId + "_req.json");
                    string resPath = Path.Combine(tmpDir, jobId + "_res.json");

                    var reqPayload = new Dictionary<string, object>
                    {
                        { "audioPath", audioFull },
                        { "useVocalSep", useVocalSep && (bool)st["hasVocalSepModel"] },
                        { "lines", linesObj }
                    };
                    File.WriteAllText(reqPath, _json.Serialize(reqPayload), _utf8NoBom);

                    var job = new AlignJobState
                    {
                        JobId = jobId,
                        Running = true,
                        Done = false,
                        Ok = false,
                        Cancelled = false,
                        Pct = 1,
                        Msg = "🚀 正在启动离线 AI 人声分离与 CTC 逐词引擎..."
                    };
                    _alignJobs[jobId] = job;

                    string alignerExe = Path.Combine(_modelsDir, "aligner", "YinsangcVocalAligner.exe");
                    ThreadPool.QueueUserWorkItem(_ =>
                    {
                        var errTail = new List<string>();
                        try
                        {
                            var psi = new ProcessStartInfo
                            {
                                FileName = alignerExe,
                                Arguments = "--input \"" + reqPath + "\" --output \"" + resPath + "\"",
                                WorkingDirectory = Path.GetDirectoryName(alignerExe),
                                UseShellExecute = false,
                                CreateNoWindow = true,
                                RedirectStandardError = true,
                                RedirectStandardOutput = true,
                                StandardErrorEncoding = Encoding.UTF8,
                                StandardOutputEncoding = Encoding.UTF8
                            };
                            using (var proc = Process.Start(psi))
                            {
                                lock (job.Sync) { job.Proc = proc; }
                                // Drain stdout asynchronously so child never blocks
                                ThreadPool.QueueUserWorkItem(__ =>
                                {
                                    try { while (proc.StandardOutput.ReadLine() != null) { } } catch { }
                                });
                                string line;
                                while ((line = proc.StandardError.ReadLine()) != null)
                                {
                                    if (line.StartsWith("PROGRESS:", StringComparison.Ordinal))
                                    {
                                        try
                                        {
                                            var pObj = _json.Deserialize<Dictionary<string, object>>(line.Substring(9));
                                            if (pObj != null)
                                            {
                                                lock (job.Sync)
                                                {
                                                    if (pObj.ContainsKey("pct") && pObj["pct"] != null) job.Pct = Convert.ToInt32(pObj["pct"]);
                                                    if (pObj.ContainsKey("msg") && pObj["msg"] != null) job.Msg = pObj["msg"].ToString();
                                                }
                                            }
                                        }
                                        catch { }
                                    }
                                    else if (!string.IsNullOrWhiteSpace(line))
                                    {
                                        errTail.Add(line);
                                        if (errTail.Count > 12) errTail.RemoveAt(0);
                                    }
                                }
                                proc.WaitForExit();
                                lock (job.Sync) { job.Proc = null; }

                                if (job.Cancelled)
                                {
                                    job.Ok = false;
                                }
                                else if (File.Exists(resPath))
                                {
                                    string rawRes = File.ReadAllText(resPath, _utf8NoBom);
                                    var parsedRes = _json.Deserialize<Dictionary<string, object>>(rawRes);
                                    bool resOk = parsedRes != null && parsedRes.ContainsKey("ok") && Convert.ToBoolean(parsedRes["ok"]);
                                    lock (job.Sync)
                                    {
                                        job.ResultObj = parsedRes;
                                        job.Ok = resOk;
                                        if (resOk)
                                        {
                                            job.Pct = 100;
                                        }
                                        else
                                        {
                                            job.Error = (parsedRes != null && parsedRes.ContainsKey("error") && parsedRes["error"] != null)
                                                ? parsedRes["error"].ToString()
                                                : "本地 AI 对齐未返回有效结果";
                                        }
                                    }
                                }
                                else
                                {
                                    lock (job.Sync)
                                    {
                                        job.Ok = false;
                                        job.Error = errTail.Count > 0 ? string.Join(" | ", errTail.ToArray()) : ("对齐引擎异常退出 (code " + proc.ExitCode + ")");
                                    }
                                }
                            }
                        }
                        catch (Exception ex)
                        {
                            if (!job.Cancelled)
                            {
                                lock (job.Sync)
                                {
                                    job.Ok = false;
                                    job.Error = ex.Message;
                                }
                            }
                        }
                        finally
                        {
                            job.Running = false;
                            job.Done = true;
                            try { if (File.Exists(reqPath)) File.Delete(reqPath); } catch { }
                            try { if (File.Exists(resPath)) File.Delete(resPath); } catch { }
                        }
                    });

                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "jobId", jobId }
                    });
                }
                catch (Exception ex)
                {
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
                }
                return;
            }

            if (path == "/api/ai-align/poll" && method == "GET")
            {
                string jobId = query.ContainsKey("jobId") ? query["jobId"] : "";
                AlignJobState job;
                if (string.IsNullOrEmpty(jobId) || !_alignJobs.TryGetValue(jobId, out job))
                {
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "error", "任务不存在或已清理" } });
                    return;
                }
                Dictionary<string, object> resp;
                lock (job.Sync)
                {
                    resp = new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "jobId", job.JobId },
                        { "running", job.Running },
                        { "done", job.Done },
                        { "alignedOk", job.Ok },
                        { "cancelled", job.Cancelled },
                        { "pct", job.Pct },
                        { "msg", job.Msg ?? "" },
                        { "error", job.Error ?? "" },
                        { "result", job.Done ? job.ResultObj : null }
                    };
                }
                if (job.Done)
                {
                    AlignJobState removed;
                    _alignJobs.TryRemove(jobId, out removed);
                }
                SendJson(ns, 200, resp);
                return;
            }

            if (path == "/api/ai-align/cancel" && method == "POST")
            {
                string jobId = "";
                try
                {
                    var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                    if (obj != null && obj.ContainsKey("jobId") && obj["jobId"] != null) jobId = obj["jobId"].ToString();
                }
                catch { }
                if (!string.IsNullOrEmpty(jobId))
                {
                    AlignJobState job;
                    if (_alignJobs.TryGetValue(jobId, out job))
                    {
                        job.Cancelled = true;
                        job.Running = false;
                        job.Done = true;
                        lock (job.Sync)
                        {
                            job.Msg = "已取消本地 AI 对齐";
                            try { if (job.Proc != null && !job.Proc.HasExited) job.Proc.Kill(); } catch { }
                        }
                    }
                }
                else
                {
                    CancelAllRunningAlignJobs();
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                return;
            }

            // ---- Optional On-Demand Word-Level Lyrics Search (NetEase YRC + LRC — Strictly Manual Pick, Never Auto-Overwrites) ----
            if (path == "/api/lyrics/word-search" && method == "GET")
            {
                string q = query.ContainsKey("q") ? query["q"].Trim() : "";
                string track = query.ContainsKey("track") ? query["track"].Trim() : "";
                string artist = query.ContainsKey("artist") ? query["artist"].Trim() : "";
                double targetDur = 0;
                if (query.ContainsKey("duration")) double.TryParse(query["duration"], NumberStyles.Any, CultureInfo.InvariantCulture, out targetDur);

                string keyword = !string.IsNullOrWhiteSpace(q)
                    ? q
                    : (string.IsNullOrWhiteSpace(artist) ? track : (track + " " + artist).Trim());
                if (string.IsNullOrWhiteSpace(keyword))
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "缺少搜索关键词" } });
                    return;
                }

                try
                {
                    string searchUrl = "https://music.163.com/api/cloudsearch/pc?s=" + Uri.EscapeDataString(keyword) + "&type=1&limit=6";
                    var sReq = (HttpWebRequest)WebRequest.Create(searchUrl);
                    sReq.Method = "GET";
                    sReq.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
                    sReq.Referer = "https://music.163.com/";
                    sReq.Timeout = 7000;
                    sReq.ReadWriteTimeout = 7000;
                    string searchRaw;
                    using (var sResp = (HttpWebResponse)sReq.GetResponse())
                    using (var sr = new StreamReader(sResp.GetResponseStream(), _utf8NoBom))
                    {
                        searchRaw = sr.ReadToEnd();
                    }

                    var searchObj = _json.Deserialize<Dictionary<string, object>>(searchRaw);
                    var resDict = GetDictObj(searchObj, "result");
                    var songsEnum = GetDictArr(resDict, "songs");
                    var candidates = new List<Dictionary<string, object>>();
                    if (songsEnum != null)
                    {
                        foreach (var el in songsEnum)
                        {
                            var sd = el as Dictionary<string, object>;
                            if (sd == null || !sd.ContainsKey("id") || sd["id"] == null) continue;
                            long sid = Convert.ToInt64(sd["id"]);
                            string sName = sd.ContainsKey("name") && sd["name"] != null ? sd["name"].ToString() : "";
                            double durSec = GetDictDouble(sd, "dt", 0) / 1000.0;
                            double durDiff = (targetDur > 1 && durSec > 1) ? Math.Abs(durSec - targetDur) : 9999.0;
                            var arList = new List<string>();
                            var ars = GetDictArr(sd, "ar");
                            if (ars != null)
                            {
                                foreach (var aEl in ars)
                                {
                                    var ad = aEl as Dictionary<string, object>;
                                    if (ad != null && ad.ContainsKey("name") && ad["name"] != null) arList.Add(ad["name"].ToString());
                                }
                            }
                            string alName = "";
                            var alDict = GetDictObj(sd, "al");
                            if (alDict != null && alDict.ContainsKey("name") && alDict["name"] != null) alName = alDict["name"].ToString();

                            candidates.Add(new Dictionary<string, object>
                            {
                                { "id", sid },
                                { "trackName", sName },
                                { "artistName", string.Join(" / ", arList.ToArray()) },
                                { "albumName", alName },
                                { "duration", Math.Round(durSec, 1) },
                                { "durDiff", Math.Round(durDiff, 2) }
                            });
                        }
                    }

                    candidates.Sort((a, b) => Convert.ToDouble(a["durDiff"]).CompareTo(Convert.ToDouble(b["durDiff"])));
                    if (candidates.Count > 5) candidates = candidates.GetRange(0, 5);

                    var items = new List<Dictionary<string, object>>();
                    foreach (var c in candidates)
                    {
                        try
                        {
                            string lUrl = "https://interface3.music.163.com/api/song/lyric?id=" + c["id"] + "&lv=-1&yv=-1&tv=-1";
                            var lReq = (HttpWebRequest)WebRequest.Create(lUrl);
                            lReq.Method = "GET";
                            lReq.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
                            lReq.Referer = "https://music.163.com/";
                            lReq.Timeout = 6000;
                            lReq.ReadWriteTimeout = 6000;
                            string lRaw;
                            using (var lResp = (HttpWebResponse)lReq.GetResponse())
                            using (var sr = new StreamReader(lResp.GetResponseStream(), _utf8NoBom))
                            {
                                lRaw = sr.ReadToEnd();
                            }
                            var lObj = _json.Deserialize<Dictionary<string, object>>(lRaw);
                            var yrcDict = GetDictObj(lObj, "yrc");
                            var lrcDict = GetDictObj(lObj, "lrc");
                            string yrcTxt = (yrcDict != null && yrcDict.ContainsKey("lyric") && yrcDict["lyric"] != null) ? yrcDict["lyric"].ToString() : "";
                            string lrcTxt = (lrcDict != null && lrcDict.ContainsKey("lyric") && lrcDict["lyric"] != null) ? lrcDict["lyric"].ToString() : "";
                            bool hasWordTimes = !string.IsNullOrWhiteSpace(yrcTxt) && Regex.Matches(yrcTxt, @"\(\d+,\d+,\d+\)").Count >= 12;
                            bool hasLrc = !string.IsNullOrWhiteSpace(lrcTxt) && Regex.IsMatch(lrcTxt, @"\[\d+:\d+");
                            if (!hasWordTimes && !hasLrc) continue;

                            c["source"] = "netease";
                            c["hasWordTimes"] = hasWordTimes;
                            c["yrc"] = hasWordTimes ? yrcTxt : "";
                            c["lrc"] = hasLrc ? lrcTxt : "";
                            items.Add(c);
                        }
                        catch { }
                    }

                    // Sort: true word-by-word YRC first, then closest duration match
                    items.Sort((a, b) =>
                    {
                        int wa = (bool)a["hasWordTimes"] ? 0 : 1;
                        int wb = (bool)b["hasWordTimes"] ? 0 : 1;
                        if (wa != wb) return wa - wb;
                        return Convert.ToDouble(a["durDiff"]).CompareTo(Convert.ToDouble(b["durDiff"]));
                    });

                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "count", items.Count },
                        { "items", items }
                    });
                }
                catch (Exception ex)
                {
                    SendJson(ns, 200, new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "count", 0 },
                        { "items", new List<object>() },
                        { "error", ex.Message }
                    });
                }
                return;
            }

            // ---- Real-Time Studio State & Live Command Bus (for kinetic-lyrics MCP) ----
            if (path == "/api/studio/state" && method == "POST")
            {
                string raw = _utf8NoBom.GetString(body);
                lock (_busLock)
                {
                    _studioStateJson = string.IsNullOrWhiteSpace(raw) ? "null" : raw;
                    _studioLastSeenMs = NowMs();
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                return;
            }

            if (path == "/api/studio/state" && method == "GET")
            {
                string stJson;
                long seen;
                lock (_busLock)
                {
                    stJson = _studioStateJson;
                    seen = _studioLastSeenMs;
                }
                bool connected = (NowMs() - seen) < 15000;
                string resp = "{\"ok\":true,\"connected\":" + (connected ? "true" : "false")
                    + ",\"updatedAt\":" + seen + ",\"state\":" + stJson + "}";
                SendRaw(ns, 200, "application/json; charset=utf-8", _utf8NoBom.GetBytes(resp));
                return;
            }

            if (path == "/api/studio/command" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                if (obj == null)
                {
                    SendJson(ns, 400, new Dictionary<string, object> { { "ok", false }, { "error", "Invalid command JSON" } });
                    return;
                }
                int seq;
                lock (_busLock)
                {
                    seq = ++_cmdSeq;
                    obj["seq"] = seq;
                    obj["ts"] = NowMs();
                    _cmdQueue.Add(obj);
                    if (_cmdQueue.Count > 60) _cmdQueue.RemoveRange(0, _cmdQueue.Count - 60);
                }
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "seq", seq },
                    { "id", obj.ContainsKey("id") ? obj["id"] : "" }
                });
                return;
            }

            if (path == "/api/studio/commands" && method == "GET")
            {
                int since = 0;
                if (query.ContainsKey("since")) int.TryParse(query["since"], out since);
                var list = new List<Dictionary<string, object>>();
                int curSeq;
                lock (_busLock)
                {
                    _studioLastSeenMs = NowMs();
                    curSeq = _cmdSeq;
                    foreach (var c in _cmdQueue)
                    {
                        int s = Convert.ToInt32(c["seq"]);
                        if (s > since) list.Add(c);
                    }
                }
                SendJson(ns, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "seq", curSeq },
                    { "commands", list }
                });
                return;
            }

            if (path == "/api/studio/command-result" && method == "POST")
            {
                string raw = _utf8NoBom.GetString(body);
                var obj = _json.Deserialize<Dictionary<string, object>>(raw);
                string cid = obj != null && obj.ContainsKey("id") && obj["id"] != null ? obj["id"].ToString() : "";
                if (!string.IsNullOrEmpty(cid))
                {
                    _cmdResults[cid] = raw;
                }
                SendJson(ns, 200, new Dictionary<string, object> { { "ok", true } });
                return;
            }

            if (path == "/api/studio/command-result" && method == "GET")
            {
                string cid = query.ContainsKey("id") ? query["id"] : "";
                string raw;
                if (!string.IsNullOrEmpty(cid) && _cmdResults.TryGetValue(cid, out raw))
                {
                    string wrapped = "{\"ready\":true," + raw.TrimStart('{');
                    SendRaw(ns, 200, "application/json; charset=utf-8", _utf8NoBom.GetBytes(wrapped));
                }
                else
                {
                    SendJson(ns, 200, new Dictionary<string, object> { { "ready", false } });
                }
                return;
            }

            // ---- Live Local Jianying MCP Daemon Proxy (/api/jy/* -> mcp/jy-bridge.js) ----
            if (path.StartsWith("/api/jy/", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    int jPort = EnsureJyBridgeRunning();
                    string sub = path.Substring(7); // keeps leading '/'
                    var qParts = new List<string>();
                    foreach (var kv in query) qParts.Add(Uri.EscapeDataString(kv.Key) + "=" + Uri.EscapeDataString(kv.Value ?? ""));
                    string qs = qParts.Count > 0 ? ("?" + string.Join("&", qParts.ToArray())) : "";
                    string targetUrl = "http://127.0.0.1:" + jPort + sub + qs;
                    var req = (HttpWebRequest)WebRequest.Create(targetUrl);
                    req.Method = method;
                    req.Timeout = 120000;
                    req.ReadWriteTimeout = 120000;
                    if (method == "POST")
                    {
                        req.ContentType = "application/json; charset=utf-8";
                        req.ContentLength = body.Length;
                        using (var rs = req.GetRequestStream()) rs.Write(body, 0, body.Length);
                    }
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var msOut = new MemoryStream())
                    {
                        resp.GetResponseStream().CopyTo(msOut);
                        SendRaw(ns, (int)resp.StatusCode, "application/json; charset=utf-8", msOut.ToArray());
                    }
                }
                catch (WebException wex)
                {
                    string errTxt = wex.Message;
                    if (wex.Response != null)
                    {
                        using (var sr = new StreamReader(wex.Response.GetResponseStream(), _utf8NoBom)) errTxt = sr.ReadToEnd();
                    }
                    SendJson(ns, 502, new Dictionary<string, object> { { "ok", false }, { "error", errTxt } });
                }
                catch (Exception ex)
                {
                    SendJson(ns, 500, new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
                }
                return;
            }

            if (path == "/api/ai-direct" && method == "POST")
            {
                var obj = _json.Deserialize<Dictionary<string, object>>(_utf8NoBom.GetString(body));
                string endpoint = obj != null && obj.ContainsKey("endpoint") && obj["endpoint"] != null ? obj["endpoint"].ToString() : "https://generativelanguage.googleapis.com/v1/interactions";
                string apiKey = obj != null && obj.ContainsKey("apiKey") && obj["apiKey"] != null ? obj["apiKey"].ToString() : "";
                string payloadJson = _json.Serialize(obj["payload"]);
                byte[] payloadBytes = _utf8NoBom.GetBytes(payloadJson);

                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(endpoint);
                    req.Method = "POST";
                    req.ContentType = "application/json; charset=utf-8";
                    req.Timeout = 180000;
                    req.ReadWriteTimeout = 180000;
                    if (!string.IsNullOrEmpty(apiKey)) req.Headers["x-goog-api-key"] = apiKey;
                    req.ContentLength = payloadBytes.Length;
                    using (var rs = req.GetRequestStream()) rs.Write(payloadBytes, 0, payloadBytes.Length);
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var sr = new StreamReader(resp.GetResponseStream(), _utf8NoBom))
                    {
                        string respBody = sr.ReadToEnd();
                        SendJson(ns, 200, new Dictionary<string, object> { { "ok", true }, { "status", (int)resp.StatusCode }, { "body", respBody } });
                    }
                }
                catch (WebException wex)
                {
                    string errBody = wex.Message;
                    int status = 502;
                    if (wex.Response != null)
                    {
                        var hresp = wex.Response as HttpWebResponse;
                        if (hresp != null) status = (int)hresp.StatusCode;
                        using (var sr = new StreamReader(wex.Response.GetResponseStream(), _utf8NoBom)) errBody = sr.ReadToEnd();
                    }
                    SendJson(ns, 200, new Dictionary<string, object> { { "ok", false }, { "status", status }, { "error", errBody } });
                }
                return;
            }

            // Static file serving
            string rel = (path == "/" || string.IsNullOrEmpty(path)) ? "index.html" : path.TrimStart('/');
            if (rel.Contains(".."))
            {
                SendRaw(ns, 403, "text/plain", Encoding.UTF8.GetBytes("Forbidden"));
                return;
            }

            string targetFile = null;
            if (rel.StartsWith("sample/", StringComparison.OrdinalIgnoreCase))
            {
                string cand = Path.Combine(_sampleDir, rel.Substring(7).Replace('/', '\\'));
                if (File.Exists(cand)) targetFile = cand;
            }
            else
            {
                string cand = Path.Combine(_webDir, rel.Replace('/', '\\'));
                if (File.Exists(cand)) targetFile = cand;
            }

            if (targetFile != null)
            {
                byte[] data = File.ReadAllBytes(targetFile);
                SendRaw(ns, 200, GetMimeType(targetFile), data);
            }
            else
            {
                SendRaw(ns, 404, "text/plain", Encoding.UTF8.GetBytes("Not Found"));
            }
        }

        private string ReadSavedConfigValue(string key)
        {
            try
            {
                string cfgPath = Path.Combine(_presetsDir, "studio_config.json");
                if (!File.Exists(cfgPath)) return "";
                string raw = File.ReadAllText(cfgPath, _utf8NoBom);
                var parsed = _json.Deserialize<Dictionary<string, object>>(raw);
                if (parsed != null && parsed.ContainsKey(key) && parsed[key] != null)
                {
                    return parsed[key].ToString().Trim().Replace('\\', '/').TrimEnd('/');
                }
            }
            catch { }
            return "";
        }

        private void SaveConfigValue(string key, string normPath)
        {
            try
            {
                lock (_libLock)
                {
                    Directory.CreateDirectory(_presetsDir);
                    string cfgPath = Path.Combine(_presetsDir, "studio_config.json");
                    Dictionary<string, object> parsed = null;
                    if (File.Exists(cfgPath))
                    {
                        try { parsed = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(cfgPath, _utf8NoBom)); } catch { }
                    }
                    if (parsed == null) parsed = new Dictionary<string, object>();
                    parsed[key] = normPath;
                    File.WriteAllText(cfgPath, _json.Serialize(parsed), _utf8NoBom);
                }
            }
            catch { }
        }

        private string ReadSavedDraftRoot()
        {
            return ReadSavedConfigValue("draftRoot");
        }

        private void SaveDraftRoot(string normPath)
        {
            SaveConfigValue("draftRoot", normPath);
        }

        private List<string> FindJianyingDraftRoots()
        {
            var list = new List<string>();
            string saved = ReadSavedDraftRoot();
            if (!string.IsNullOrEmpty(saved))
            {
                list.Add(saved);
            }

            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            try
            {
                string settingsPath = Path.Combine(localApp, @"JianyingPro\User Data\Config\settings");
                if (File.Exists(settingsPath))
                {
                    string raw = File.ReadAllText(settingsPath, Encoding.UTF8);
                    var m = Regex.Match(raw, @"draft_root_path\s*=\s*([^\r\n]+)");
                    if (m.Success)
                    {
                        string p = m.Groups[1].Value.Trim().Trim('"');
                        if (!string.IsNullOrEmpty(p) && Directory.Exists(p)) list.Add(p.Replace('\\', '/'));
                    }
                }
            }
            catch { }

            string defPath = Path.Combine(localApp, @"JianyingPro\User Data\Projects\com.lveditor.draft");
            try { if (Directory.Exists(defPath)) list.Add(defPath.Replace('\\', '/')); } catch { }

            foreach (string d in new[] { @"D:\JianyingPro Drafts", @"E:\JianyingPro Drafts", @"C:\JianyingPro Drafts", @"D:\剪映草稿", @"E:\剪映草稿" })
            {
                try { if (Directory.Exists(d)) list.Add(d.Replace('\\', '/')); } catch { }
            }

            if (list.Count == 0) list.Add(defPath.Replace('\\', '/'));
            var uniq = new List<string>();
            foreach (string item in list)
            {
                if (!uniq.Contains(item)) uniq.Add(item);
            }
            return uniq;
        }

        private static T RunSta<T>(Func<T> fn)
        {
            T result = default(T);
            Exception err = null;
            var th = new Thread(() =>
            {
                try { result = fn(); }
                catch (Exception ex) { err = ex; }
            });
            th.SetApartmentState(ApartmentState.STA);
            th.Start();
            th.Join();
            if (err != null) throw err;
            return result;
        }

        private void SendJson(NetworkStream ns, int code, object obj)
        {
            byte[] data = _utf8NoBom.GetBytes(_json.Serialize(obj));
            SendRaw(ns, code, "application/json; charset=utf-8", data);
        }

        private void SendRaw(NetworkStream ns, int code, string contentType, byte[] data, string extraHeaders = "")
        {
            string reason = code == 200 ? "OK" : code == 204 ? "No Content" : code == 400 ? "Bad Request" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : code == 409 ? "Conflict" : "Internal Server Error";
            string hdr = "HTTP/1.1 " + code + " " + reason + "\r\n"
                + "Content-Type: " + contentType + "\r\n"
                + "Content-Length: " + data.Length + "\r\n"
                + "Cache-Control: no-store\r\n"
                + (string.IsNullOrEmpty(extraHeaders) ? "" : extraHeaders)
                + "Connection: close\r\n\r\n";
            byte[] hb = Encoding.ASCII.GetBytes(hdr);
            ns.Write(hb, 0, hb.Length);
            if (data.Length > 0) ns.Write(data, 0, data.Length);
        }

        private void ServeFileWithRange(NetworkStream ns, string filePath, string rangeHdr)
        {
            var fi = new FileInfo(filePath);
            long total = fi.Length;
            long start = 0, end = total - 1;
            bool partial = false;
            if (!string.IsNullOrEmpty(rangeHdr))
            {
                var m = Regex.Match(rangeHdr, @"bytes=(\d*)-(\d*)");
                if (m.Success)
                {
                    if (!string.IsNullOrEmpty(m.Groups[1].Value)) start = long.Parse(m.Groups[1].Value);
                    if (!string.IsNullOrEmpty(m.Groups[2].Value)) end = long.Parse(m.Groups[2].Value);
                    if (end >= total) end = total - 1;
                    partial = true;
                }
            }
            long len = (end - start) + 1;
            string hdr = "HTTP/1.1 " + (partial ? "206 Partial Content" : "200 OK") + "\r\n"
                + "Content-Type: " + GetMimeType(filePath) + "\r\n"
                + "Accept-Ranges: bytes\r\n"
                + (partial ? ("Content-Range: bytes " + start + "-" + end + "/" + total + "\r\n") : "")
                + "Content-Length: " + len + "\r\n"
                + "Connection: close\r\n\r\n";
            byte[] hb = Encoding.ASCII.GetBytes(hdr);
            ns.Write(hb, 0, hb.Length);

            using (var fs = File.OpenRead(filePath))
            {
                fs.Seek(start, SeekOrigin.Begin);
                byte[] buf = new byte[65536];
                long rem = len;
                while (rem > 0)
                {
                    int r = fs.Read(buf, 0, (int)Math.Min(buf.Length, rem));
                    if (r <= 0) break;
                    ns.Write(buf, 0, r);
                    rem -= r;
                }
            }
        }

        private static string GetMimeType(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css":  return "text/css; charset=utf-8";
                case ".js":   return "application/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".lrc":
                case ".srt":
                case ".txt":  return "text/plain; charset=utf-8";
                case ".png":  return "image/png";
                case ".jpg":  return "image/jpeg";
                case ".svg":  return "image/svg+xml";
                case ".mp4":  return "video/mp4";
                case ".mov":  return "video/quicktime";
                case ".webm": return "video/webm";
                case ".mp3":  return "audio/mpeg";
                case ".wav":  return "audio/wav";
                case ".m4a":  return "audio/mp4";
                case ".flac": return "audio/flac";
                case ".ogg":  return "audio/ogg";
                default:      return "application/octet-stream";
            }
        }
    }
}
'@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies @('System.Windows.Forms', 'System.Web.Extensions', 'System.Drawing')

$server = New-Object KineticLyricsBridge.LocalBridgeServer($WebDir, $SampleDir, $BlueprintsDir, $BriefsDir, $ChatDir, $RendersDir, $UploadsDir, $PresetsDir, $McpDir)
$server.Start($Port)
$url = "http://127.0.0.1:$($server.BoundPort)/"

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Yinsangc Lyrics Studio · 剪映 12.0.0 动态歌词排版插件" -ForegroundColor White
Write-Host "  本地服务已运行: $url" -ForegroundColor Green
Write-Host "  请保持此窗口打开；关闭此窗口即退出插件服务。" -ForegroundColor DarkGray
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

if (-not $NoBrowser) {
    $edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
    if (-not (Test-Path $edge)) { $edge = 'C:\Program Files\Google\Chrome\Application\chrome.exe' }
    if ($FloatApp) {
        $compactUrl = "${url}?mode=float"
        if (Test-Path $edge) {
            Start-Process $edge -ArgumentList @("--app=$compactUrl", '--window-size=475,860')
            Start-Job -ScriptBlock {
                param($portNum)
                Start-Sleep -Milliseconds 1600
                for ($i = 0; $i -lt 5; $i++) {
                    try {
                        $wc = New-Object System.Net.WebClient
                        $wc.Headers.Add('Content-Type','application/json')
                        $res = $wc.UploadString("http://127.0.0.1:$portNum/api/window/topmost", 'POST', '{"enabled":false,"dockRight":true}')
                        if ($res -match '"ok":true') { break }
                    } catch {}
                    Start-Sleep -Milliseconds 500
                }
            } -ArgumentList $server.BoundPort | Out-Null
        } else {
            Start-Process $compactUrl
        }
    } else {
        if (Test-Path $edge) {
            Start-Process $edge -ArgumentList @("--app=$url", '--window-size=1440,900')
        } else {
            Start-Process $url
        }
    }
}

try {
    $server.ServeForever()
} finally {
    $server.Stop()
}
