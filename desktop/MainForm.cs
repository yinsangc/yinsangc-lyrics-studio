using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using KineticLyricsBridge;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace YinsangcLyricsDesktop
{
    public class MainForm : Form
    {
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        private const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;

        private readonly string _appRoot;
        private readonly bool _floatMode;
        private readonly int _requestedPort;
        private LocalBridgeServer _server;
        private Thread _serverThread;
        private WebView2 _webView;
        private Label _loadingLabel;
        private bool _isFullscreen;
        private FormBorderStyle _savedBorderStyle;
        private FormWindowState _savedWindowState;
        private Rectangle _savedBounds;
        private string _windowStatePath;

        public MainForm(string appRoot, int requestedPort, bool floatMode)
        {
            _appRoot = appRoot;
            _requestedPort = requestedPort;
            _floatMode = floatMode;
            _windowStatePath = Path.Combine(appRoot, "presets", "window_state.json");

            Text = "Yinsangc Lyrics Studio · 动态歌词排版工作台";
            BackColor = Color.FromArgb(13, 15, 23);
            ForeColor = Color.FromArgb(241, 245, 249);
            MinimumSize = new Size(420, 620);
            StartPosition = FormStartPosition.CenterScreen;
            KeyPreview = true;

            LoadEmbeddedIcon();

            if (_floatMode)
            {
                var wa = Screen.PrimaryScreen.WorkingArea;
                int w = Math.Min(475, Math.Max(420, (int)(wa.Width * 0.30)));
                int h = Math.Max(680, wa.Height - 24);
                StartPosition = FormStartPosition.Manual;
                Bounds = new Rectangle(wa.Right - w - 10, wa.Top + 12, w, h);
            }
            else if (!TryRestoreWindowState())
            {
                var wa = Screen.PrimaryScreen.WorkingArea;
                int w = Math.Min(1520, wa.Width - 40);
                int h = Math.Min(940, wa.Height - 40);
                Size = new Size(w, h);
            }

            _loadingLabel = new Label
            {
                Dock = DockStyle.Fill,
                Text = "正在启动 Yinsangc Lyrics Studio 引擎…",
                TextAlign = ContentAlignment.MiddleCenter,
                Font = new Font("Microsoft YaHei UI", 12f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                BackColor = Color.FromArgb(13, 15, 23)
            };
            Controls.Add(_loadingLabel);

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(13, 15, 23),
                Visible = false
            };
            Controls.Add(_webView);

            HandleCreated += (s, e) => EnableDarkTitleBar();
            Shown += async (s, e) => await InitializeStudioAsync();
            FormClosing += OnStudioClosing;
            KeyDown += OnStudioKeyDown;
        }

        private void LoadEmbeddedIcon()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using (var stream = asm.GetManifestResourceStream("YinsangcLyricsDesktop.app.ico"))
                {
                    if (stream != null) Icon = new Icon(stream);
                }
            }
            catch { }
        }

        private void EnableDarkTitleBar()
        {
            try
            {
                int useDark = 1;
                if (DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref useDark, sizeof(int)) != 0)
                {
                    DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1, ref useDark, sizeof(int));
                }
            }
            catch { }
        }

        private async Task InitializeStudioAsync()
        {
            try
            {
                StartEmbeddedBridgeServer();
                string baseUrl = $"http://127.0.0.1:{_server.BoundPort}/" + (_floatMode ? "?mode=float" : "");

                // Keep WebView2 user-data portable next to app (or fallback to LocalAppData if read-only)
                string userDataDir = Path.Combine(_appRoot, ".desktop_webview2");
                try { Directory.CreateDirectory(userDataDir); }
                catch
                {
                    userDataDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "YinsangcLyricsStudio", "WebView2");
                    Directory.CreateDirectory(userDataDir);
                }

                var envOptions = new CoreWebView2EnvironmentOptions(
                    "--autoplay-policy=no-user-gesture-required --enable-features=WebCodecs");
                var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, envOptions);
                await _webView.EnsureCoreWebView2Async(env);

                var settings = _webView.CoreWebView2.Settings;
                settings.AreDefaultContextMenusEnabled = false; // Full ownership of Right-Click for Studio!
                settings.IsStatusBarEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.AreDevToolsEnabled = true;             // F12 stays available for debugging/plugins
                settings.IsBuiltInErrorPageEnabled = true;

                _webView.CoreWebView2.NewWindowRequested += (s, args) =>
                {
                    if (!string.IsNullOrEmpty(args.Uri) && !args.Uri.StartsWith("http://127.0.0.1", StringComparison.OrdinalIgnoreCase))
                    {
                        args.Handled = true;
                        try { Process.Start(new ProcessStartInfo(args.Uri) { UseShellExecute = true }); } catch { }
                    }
                };

                _webView.CoreWebView2.NavigationCompleted += (s, args) =>
                {
                    _webView.Visible = true;
                    if (_loadingLabel != null)
                    {
                        _loadingLabel.Visible = false;
                    }
                };

                _webView.CoreWebView2.DocumentTitleChanged += (s, args) =>
                {
                    string t = _webView.CoreWebView2.DocumentTitle;
                    if (!string.IsNullOrWhiteSpace(t)) Text = t;
                };

                _webView.CoreWebView2.Navigate(baseUrl);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "启动 Yinsangc Lyrics Studio 失败：\n\n" + ex.Message +
                    "\n\n请确认系统已安装 Microsoft Edge WebView2 Runtime（Windows 10/11 默认自带），且 web/ 目录位于程序同级目录。",
                    "Yinsangc Lyrics Studio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Close();
            }
        }

        private void StartEmbeddedBridgeServer()
        {
            string webDir = Path.Combine(_appRoot, "web");
            string sampleDir = Path.Combine(_appRoot, "sample");
            string blueprintsDir = Path.Combine(_appRoot, "blueprints");
            string briefsDir = Path.Combine(_appRoot, "briefs");
            string chatDir = Path.Combine(_appRoot, "chat");
            string rendersDir = Path.Combine(_appRoot, "renders");
            string uploadsDir = Path.Combine(_appRoot, "uploads");
            string presetsDir = Path.Combine(_appRoot, "presets");
            string mcpDir = Path.Combine(_appRoot, "mcp");

            Directory.CreateDirectory(blueprintsDir);
            Directory.CreateDirectory(briefsDir);
            Directory.CreateDirectory(chatDir);
            Directory.CreateDirectory(rendersDir);
            Directory.CreateDirectory(uploadsDir);
            Directory.CreateDirectory(presetsDir);

            LocalBridgeServer.NativeWindowHandler = (topMost, dockRight, expand) =>
            {
                try
                {
                    if (IsDisposed || !IsHandleCreated) return false;
                    BeginInvoke((Action)(() => ApplyNativeWindowMode(topMost, dockRight, expand)));
                    return true;
                }
                catch { return false; }
            };

            _server = new LocalBridgeServer(
                webDir, sampleDir, blueprintsDir, briefsDir,
                chatDir, rendersDir, uploadsDir, presetsDir, mcpDir);
            _server.Start(_requestedPort);

            _serverThread = new Thread(() =>
            {
                try { _server.ServeForever(); } catch { }
            })
            {
                IsBackground = true,
                Name = "LocalBridgeServerThread"
            };
            _serverThread.Start();
        }

        private void ApplyNativeWindowMode(bool topMost, bool dockRight, bool expand)
        {
            TopMost = topMost;
            var wa = Screen.FromControl(this).WorkingArea;
            if (dockRight)
            {
                WindowState = FormWindowState.Normal;
                int w = Math.Min(475, Math.Max(420, (int)(wa.Width * 0.30)));
                int h = Math.Max(680, wa.Height - 24);
                Bounds = new Rectangle(wa.Right - w - 10, wa.Top + 12, w, h);
            }
            else if (expand)
            {
                WindowState = FormWindowState.Normal;
                int w = Math.Min(1520, wa.Width - 40);
                int h = Math.Min(940, wa.Height - 40);
                Bounds = new Rectangle(wa.Left + (wa.Width - w) / 2, wa.Top + (wa.Height - h) / 2, w, h);
            }
        }

        private void OnStudioKeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F5)
            {
                if (_webView?.CoreWebView2 != null) _webView.CoreWebView2.Reload();
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.F11)
            {
                ToggleFullscreen();
                e.Handled = true;
            }
        }

        private void ToggleFullscreen()
        {
            if (!_isFullscreen)
            {
                _savedBorderStyle = FormBorderStyle;
                _savedWindowState = WindowState;
                _savedBounds = Bounds;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Maximized;
                _isFullscreen = true;
            }
            else
            {
                FormBorderStyle = _savedBorderStyle;
                WindowState = _savedWindowState;
                if (_savedWindowState == FormWindowState.Normal) Bounds = _savedBounds;
                _isFullscreen = false;
            }
        }

        private bool TryRestoreWindowState()
        {
            try
            {
                if (!File.Exists(_windowStatePath)) return false;
                var json = File.ReadAllText(_windowStatePath);
                using var doc = JsonDocument.Parse(json);
                var r = doc.RootElement;
                int x = r.GetProperty("x").GetInt32();
                int y = r.GetProperty("y").GetInt32();
                int w = Math.Max(720, r.GetProperty("w").GetInt32());
                int h = Math.Max(560, r.GetProperty("h").GetInt32());
                bool max = r.TryGetProperty("maximized", out var mEl) && mEl.GetBoolean();
                var rect = new Rectangle(x, y, w, h);
                bool onScreen = false;
                foreach (var scr in Screen.AllScreens)
                {
                    if (scr.WorkingArea.IntersectsWith(rect)) { onScreen = true; break; }
                }
                if (!onScreen) return false;
                StartPosition = FormStartPosition.Manual;
                Bounds = rect;
                if (max) WindowState = FormWindowState.Maximized;
                return true;
            }
            catch { return false; }
        }

        private void SaveWindowState()
        {
            if (_floatMode || _isFullscreen) return;
            try
            {
                var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                if (b.Width < 400 || b.Height < 400) return;
                Directory.CreateDirectory(Path.GetDirectoryName(_windowStatePath));
                var payload = new { x = b.X, y = b.Y, w = b.Width, h = b.Height, maximized = WindowState == FormWindowState.Maximized };
                File.WriteAllText(_windowStatePath, JsonSerializer.Serialize(payload));
            }
            catch { }
        }

        private void OnStudioClosing(object sender, FormClosingEventArgs e)
        {
            SaveWindowState();
            LocalBridgeServer.NativeWindowHandler = null;
            try { _server?.Stop(); } catch { }
            try { _webView?.Dispose(); } catch { }
        }
    }
}
