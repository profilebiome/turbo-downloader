using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace TurboDownloader
{
    // Lanzador de escritorio: arranca el motor (Node), abre la interfaz,
    // comprueba actualizaciones y queda en la bandeja del sistema.
    internal static class Launcher
    {
        internal const string AppVersion = "1.3.0";
        private const int Port = 5180;
        private static readonly string BaseUrl = "http://127.0.0.1:" + Port + "/";
        private static Process engine;
        private static NotifyIcon tray;

        [STAThread]
        private static void Main(string[] args)
        {
            // GitHub exige TLS 1.2; .NET Framework usa SSL3/TLS1.0 por defecto.
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
            ServicePointManager.Expect100Continue = false;

            string checkOut = null;
            foreach (string arg in args)
            {
                if (arg.StartsWith("--check-update-out=", StringComparison.OrdinalIgnoreCase))
                {
                    checkOut = arg.Substring("--check-update-out=".Length).Trim('"');
                }
            }

            if (checkOut != null)
            {
                File.WriteAllText(checkOut, CheckUpdateJson(), Encoding.UTF8);
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (!IsHealthy())
            {
                StartEngine();
                bool ready = false;
                for (int i = 0; i < 60 && !ready; i++)
                {
                    Thread.Sleep(250);
                    ready = IsHealthy();
                }
                if (!ready)
                {
                    MessageBox.Show(
                        "No se pudo iniciar el motor de descargas.\nComprueba que el puerto " + Port + " esté libre.",
                        "TURBO DOWNLOADER",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return;
                }
            }

            CreateTray();
            OpenBrowser();

            // La comprobación de actualización no bloquea el arranque.
            ThreadPool.QueueUserWorkItem(delegate { CheckAndOfferUpdate(false); });
            Application.Run();
        }

        private static string AppDir
        {
            get { return AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'); }
        }

        private static string ConfigPath
        {
            get { return Path.Combine(AppDir, "config.json"); }
        }

        private static string UpdateSource()
        {
            string env = Environment.GetEnvironmentVariable("TURBO_UPDATE_URL");
            if (!string.IsNullOrEmpty(env)) return env;
            try
            {
                if (File.Exists(ConfigPath))
                {
                    string raw = File.ReadAllText(ConfigPath);
                    Match match = Regex.Match(raw, "\"update\"\\s*:\\s*\"([^\"]+)\"");
                    if (match.Success && match.Groups[1].Value.Length > 0) return match.Groups[1].Value;
                }
            }
            catch
            {
            }
            return "";
        }

        private static string Fetch(string url)
        {
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
            request.Timeout = 6000;
            request.Proxy = null;
            request.UserAgent = "TurboDownloader/" + AppVersion;
            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        private static string Field(string raw, string name)
        {
            Match match = Regex.Match(raw, "\"" + name + "\"\\s*:\\s*\"([^\"]*)\"");
            return match.Success ? match.Groups[1].Value : null;
        }

        private static bool Newer(string remote, string local)
        {
            string[] a = (remote ?? "").Split('.');
            string[] b = (local ?? "").Split('.');
            for (int i = 0; i < Math.Max(a.Length, b.Length); i++)
            {
                int left = 0;
                int right = 0;
                int.TryParse(i < a.Length ? a[i] : "0", out left);
                int.TryParse(i < b.Length ? b[i] : "0", out right);
                if (left != right) return left > right;
            }
            return false;
        }

        private sealed class UpdateInfo
        {
            public bool Available;
            public bool Required;
            public string Version;
            public string Notes;
            public string Url;
            public string Error;
        }

        private static UpdateInfo ResolveUpdate()
        {
            UpdateInfo info = new UpdateInfo();
            string source = UpdateSource();
            if (string.IsNullOrEmpty(source))
            {
                info.Error = "sin configurar";
                return info;
            }
            try
            {
                string raw = Fetch(source);
                string version = Field(raw, "version");
                string url = Field(raw, "windows");
                info.Version = version;
                info.Notes = Field(raw, "notes");
                info.Required = Regex.IsMatch(raw, "\"required\"\\s*:\\s*true");
                if (!string.IsNullOrEmpty(version) && Newer(version, AppVersion))
                {
                    info.Available = true;
                    info.Url = Uri.IsWellFormedUriString(url, UriKind.Absolute)
                        ? url
                        : new Uri(new Uri(source), url).ToString();
                }
            }
            catch (Exception error)
            {
                info.Error = error.Message;
            }
            return info;
        }

        private static string CheckUpdateJson()
        {
            UpdateInfo info = ResolveUpdate();
            StringBuilder json = new StringBuilder();
            json.Append("{");
            json.Append("\"current\":\"" + AppVersion + "\",");
            json.Append("\"available\":" + (info.Available ? "true" : "false") + ",");
            json.Append("\"required\":" + (info.Required ? "true" : "false") + ",");
            json.Append("\"version\":\"" + (info.Version ?? "") + "\",");
            json.Append("\"url\":\"" + (info.Url ?? "") + "\",");
            json.Append("\"source\":\"" + UpdateSource().Replace("\\", "\\\\") + "\",");
            json.Append("\"error\":\"" + (info.Error ?? "").Replace("\"", "'").Replace("\\", "\\\\") + "\"");
            json.Append("}");
            return json.ToString();
        }

        private static void CheckAndOfferUpdate(bool manual)
        {
            UpdateInfo info = ResolveUpdate();

            if (!info.Available)
            {
                if (manual)
                {
                    MessageBox.Show(
                        info.Error != null
                            ? "No se pudo comprobar la actualización:\n" + info.Error
                            : "Tienes la última versión (v" + AppVersion + ").",
                        "TURBO DOWNLOADER",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information);
                }
                return;
            }

            string message = "Hay una actualización " + (info.Required ? "obligatoria" : "disponible") +
                " de TURBO DOWNLOADER.\n\n" +
                "Instalada: v" + AppVersion + "\n" +
                "Nueva: v" + info.Version + "\n\n" +
                (string.IsNullOrEmpty(info.Notes) ? "" : info.Notes + "\n\n") +
                "Se descargará y se instalará automáticamente; no hace falta abrir ninguna web.";

            DialogResult choice = info.Required
                ? (MessageBox.Show(message, "TURBO DOWNLOADER", MessageBoxButtons.OK, MessageBoxIcon.Warning) == DialogResult.OK ? DialogResult.Yes : DialogResult.No)
                : MessageBox.Show(message, "TURBO DOWNLOADER", MessageBoxButtons.YesNo, MessageBoxIcon.Information);

            if (choice == DialogResult.Yes) DownloadAndInstall(info);
        }

        private static void DownloadAndInstall(UpdateInfo info)
        {
            try
            {
                string file = Path.Combine(
                    Path.GetTempPath(),
                    "TurboDownloader-Setup-" + info.Version + ".exe");
                using (WebClient client = new WebClient())
                {
                    client.Headers.Add("User-Agent", "TurboDownloader/" + AppVersion);
                    client.DownloadFile(info.Url, file);
                }

                string exe = Path.Combine(AppDir, "Turbo Downloader.exe");
                string command = "/c ping -n 3 127.0.0.1 >nul & \"" + file + "\" /S /D=\"" + AppDir +
                    "\" & start \"\" \"" + exe + "\"";
                ProcessStartInfo start = new ProcessStartInfo("cmd.exe", command);
                start.WindowStyle = ProcessWindowStyle.Hidden;
                start.CreateNoWindow = true;
                start.UseShellExecute = false;
                Process.Start(start);
                Shutdown();
            }
            catch (Exception error)
            {
                MessageBox.Show(
                    "No se pudo descargar la actualización:\n" + error.Message,
                    "TURBO DOWNLOADER",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
        }

        private static bool IsHealthy()
        {
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(BaseUrl + "api/health");
                request.Timeout = 800;
                request.Proxy = null;
                using (WebResponse response = request.GetResponse())
                {
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        private static void StartEngine()
        {
            string node = Path.Combine(AppDir, "node", "node.exe");
            string server = Path.Combine(AppDir, "server", "index.mjs");
            if (!File.Exists(node) || !File.Exists(server))
            {
                MessageBox.Show("Faltan archivos de la instalación:\n" + node, "TURBO DOWNLOADER");
                Environment.Exit(1);
            }

            ProcessStartInfo info = new ProcessStartInfo();
            info.FileName = node;
            info.Arguments = "\"" + server + "\"";
            info.WorkingDirectory = AppDir;
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.WindowStyle = ProcessWindowStyle.Hidden;
            engine = Process.Start(info);
        }

        private static void OpenBrowser()
        {
            try
            {
                Process.Start(new ProcessStartInfo(BaseUrl) { UseShellExecute = true });
            }
            catch
            {
                MessageBox.Show("Abre esta dirección en el navegador:\n" + BaseUrl, "TURBO DOWNLOADER");
            }
        }

        private static void CreateTray()
        {
            Icon icon = null;
            try
            {
                icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
            }

            tray = new NotifyIcon();
            tray.Icon = icon ?? SystemIcons.Application;
            tray.Text = "TURBO DOWNLOADER v" + AppVersion;
            tray.Visible = true;

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("Abrir TURBO DOWNLOADER", null, delegate { OpenBrowser(); });
            menu.Items.Add("Buscar actualizaciones", null, delegate
            {
                ThreadPool.QueueUserWorkItem(delegate { CheckAndOfferUpdate(true); });
            });
            menu.Items.Add("Abrir carpeta de descargas", null, delegate
            {
                string dir = Path.Combine(AppDir, "downloads");
                Directory.CreateDirectory(dir);
                Process.Start(new ProcessStartInfo(dir) { UseShellExecute = true });
            });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Detener y salir", null, delegate { Shutdown(); });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { OpenBrowser(); };
        }

        private static void Shutdown()
        {
            try
            {
                if (engine != null && !engine.HasExited)
                {
                    engine.Kill();
                }
            }
            catch
            {
            }
            if (tray != null)
            {
                tray.Visible = false;
                tray.Dispose();
            }
            Application.Exit();
        }
    }
}
