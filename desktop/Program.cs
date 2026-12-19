using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace YinsangcLyricsDesktop
{
    internal static class Program
    {
        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [STAThread]
        static void Main(string[] args)
        {
            int port = 18642;
            bool floatMode = false;
            bool customPort = false;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i] ?? "";
                if (a.Equals("--float", StringComparison.OrdinalIgnoreCase) || a.Equals("-FloatApp", StringComparison.OrdinalIgnoreCase))
                {
                    floatMode = true;
                }
                else if ((a.Equals("--port", StringComparison.OrdinalIgnoreCase) || a.Equals("-Port", StringComparison.OrdinalIgnoreCase)) && i + 1 < args.Length)
                {
                    if (int.TryParse(args[i + 1], out int p) && p > 1024 && p < 65535)
                    {
                        port = p;
                        customPort = true;
                    }
                    i++;
                }
            }

            // Single-instance check for default launches: bring existing Studio window to front cleanly
            Mutex singleMutex = null;
            if (!customPort)
            {
                bool createdNew;
                singleMutex = new Mutex(true, "Local\\YinsangcLyricsStudio_SingleInstance_v1", out createdNew);
                if (!createdNew)
                {
                    FocusExistingStudioWindow();
                    return;
                }
            }

            try
            {
                Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                string appRoot = ResolveAppRoot();
                if (string.IsNullOrEmpty(appRoot))
                {
                    MessageBox.Show(
                        "未找到 web/index.html 界面目录。\n\n请将 YinsangcLyricsStudio.exe 放在包含 web/ 文件夹的工作目录中运行。",
                        "Yinsangc Lyrics Studio",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning);
                    return;
                }

                Application.Run(new MainForm(appRoot, port, floatMode));
            }
            finally
            {
                if (singleMutex != null)
                {
                    try { singleMutex.ReleaseMutex(); } catch { }
                    singleMutex.Dispose();
                }
            }
        }

        private static string ResolveAppRoot()
        {
            string exePath = Environment.ProcessPath;
            string[] candidates = new[]
            {
                !string.IsNullOrEmpty(exePath) ? Path.GetDirectoryName(exePath) : null,
                AppContext.BaseDirectory,
                Environment.CurrentDirectory
            };

            foreach (var start in candidates)
            {
                if (string.IsNullOrWhiteSpace(start)) continue;
                var dir = new DirectoryInfo(start);
                for (int depth = 0; depth < 5 && dir != null; depth++)
                {
                    if (File.Exists(Path.Combine(dir.FullName, "web", "index.html")))
                    {
                        return dir.FullName;
                    }
                    dir = dir.Parent;
                }
            }
            return null;
        }

        private static void FocusExistingStudioWindow()
        {
            try
            {
                EnumWindows((hWnd, lParam) =>
                {
                    if (!IsWindowVisible(hWnd)) return true;
                    var sb = new StringBuilder(256);
                    GetWindowText(hWnd, sb, sb.Capacity);
                    string t = sb.ToString();
                    if (t.IndexOf("Yinsangc Lyrics Studio", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        ShowWindow(hWnd, 9); // SW_RESTORE
                        SetForegroundWindow(hWnd);
                        return false;
                    }
                    return true;
                }, IntPtr.Zero);
            }
            catch { }
        }
    }
}
