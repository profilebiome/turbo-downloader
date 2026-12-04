using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

namespace TurboDownloader
{
    // Instalador de TURBO DOWNLOADER (una sola ventana, sin administrador).
    internal static class Installer
    {
        private const string Product = "TURBO DOWNLOADER";
        private const string AppVersion = "1.3.0";
        // Cambia esta URL por la de tu repositorio cuando lo subas a GitHub.
        private const string UpdateSource =
            "https://raw.githubusercontent.com/profilebiome/turbo-downloader/main/version.json";
        private static readonly string DefaultDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Turbo Downloader");

        [STAThread]
        private static void Main(string[] args)
        {
            bool silent = false;
            string target = DefaultDir;
            foreach (string arg in args)
            {
                if (string.Equals(arg, "/S", StringComparison.OrdinalIgnoreCase)) silent = true;
                if (arg.StartsWith("/D=", StringComparison.OrdinalIgnoreCase))
                {
                    target = arg.Substring(3).Trim().Trim('"');
                }
            }

            if (silent)
            {
                int code = Install(target, true, true);
                Environment.Exit(code);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new InstallerForm());
        }

        internal static int Install(string target, bool desktopShortcut, bool quiet)
        {
            try
            {
                Directory.CreateDirectory(target);

                string zip = Path.Combine(Path.GetTempPath(), "turbo-downloader-" + Guid.NewGuid().ToString("N") + ".zip");
                using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip"))
                {
                    if (resource == null) throw new InvalidOperationException("Paquete no encontrado");
                    using (FileStream file = File.Create(zip))
                    {
                        resource.CopyTo(file);
                    }
                }

                // Actualización: reemplaza la app pero conserva descargas y configuración.
                foreach (string folder in new string[] { "dist", "server", "node" })
                {
                    string dir = Path.Combine(target, folder);
                    if (Directory.Exists(dir)) Directory.Delete(dir, true);
                }
                string running = Path.Combine(target, "Turbo Downloader.exe");
                if (File.Exists(running)) File.Delete(running);

                ZipFile.ExtractToDirectory(zip, target);
                File.Delete(zip);

                string config = Path.Combine(target, "config.json");
                // Configuración de producto: se reescribe en cada instalación/actualización.
                string json = "{\"version\":\"" + AppVersion + "\",\"update\":\"" + UpdateSource + "\"}";
                File.WriteAllText(config, json);

                string exe = Path.Combine(target, "Turbo Downloader.exe");
                CreateShortcut(
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Product + ".lnk"),
                    exe,
                    target);
                if (desktopShortcut)
                {
                    CreateShortcut(
                        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Product + ".lnk"),
                        exe,
                        target);
                }
                return 0;
            }
            catch (Exception error)
            {
                if (!quiet)
                {
                    MessageBox.Show("No se pudo instalar:\n" + error.Message, Product, MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                else
                {
                    Console.Error.WriteLine(error.Message);
                }
                return 1;
            }
        }

        private static void CreateShortcut(string linkPath, string exePath, string workingDir)
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                object shell = Activator.CreateInstance(shellType);
                object shortcut = shellType.InvokeMember(
                    "CreateShortcut",
                    BindingFlags.InvokeMethod,
                    null,
                    shell,
                    new object[] { linkPath });
                Type shortcutType = shortcut.GetType();
                shortcutType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { exePath });
                shortcutType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
                shortcutType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { exePath + ",0" });
                shortcutType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { Product });
                shortcutType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
            }
            catch
            {
                // Sin acceso a WScript: se instala igualmente sin accesos directos.
            }
        }
    }

    internal sealed class InstallerForm : Form
    {
        private readonly TextBox pathBox;
        private readonly CheckBox desktopBox;
        private readonly Button installButton;
        private readonly Button openButton;
        private readonly Label status;
        private readonly ProgressBar progress;

        public InstallerForm()
        {
            Text = "TURBO DOWNLOADER · Instalador";
            ClientSize = new Size(560, 360);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = Color.White;
            Font = new Font("Segoe UI", 9f);

            Panel banner = new Panel();
            banner.Bounds = new Rectangle(0, 0, 560, 86);
            banner.BackColor = Color.FromArgb(225, 29, 46);
            Controls.Add(banner);

            Label title = new Label();
            title.Text = "TURBO DOWNLOADER";
            title.ForeColor = Color.White;
            title.Font = new Font("Segoe UI", 20f, FontStyle.Bold);
            title.AutoSize = true;
            title.Location = new Point(24, 16);
            banner.Controls.Add(title);

            Label subtitle = new Label();
            subtitle.Text = "Gestor de descargas con motor real";
            subtitle.ForeColor = Color.FromArgb(255, 219, 221);
            subtitle.AutoSize = true;
            subtitle.Location = new Point(26, 52);
            banner.Controls.Add(subtitle);

            Label where = new Label();
            where.Text = "Instalar en:";
            where.AutoSize = true;
            where.Location = new Point(24, 108);
            Controls.Add(where);

            pathBox = new TextBox();
            pathBox.Bounds = new Rectangle(24, 130, 420, 26);
            pathBox.Text = InstallerPaths.DefaultDir;
            Controls.Add(pathBox);

            Button browse = new Button();
            browse.Text = "Examinar…";
            browse.Bounds = new Rectangle(452, 129, 84, 28);
            browse.Click += delegate
            {
                using (FolderBrowserDialog dialog = new FolderBrowserDialog())
                {
                    dialog.SelectedPath = pathBox.Text;
                    if (dialog.ShowDialog() == DialogResult.OK) pathBox.Text = dialog.SelectedPath;
                }
            };
            Controls.Add(browse);

            desktopBox = new CheckBox();
            desktopBox.Text = "Crear acceso directo en el escritorio";
            desktopBox.Checked = true;
            desktopBox.AutoSize = true;
            desktopBox.Location = new Point(24, 172);
            Controls.Add(desktopBox);

            progress = new ProgressBar();
            progress.Bounds = new Rectangle(24, 206, 512, 8);
            progress.Style = ProgressBarStyle.Marquee;
            progress.MarqueeAnimationSpeed = 0;
            progress.Visible = false;
            Controls.Add(progress);

            status = new Label();
            status.AutoSize = true;
            status.ForeColor = Color.FromArgb(90, 90, 96);
            status.Location = new Point(24, 222);
            Controls.Add(status);

            installButton = new Button();
            installButton.Text = "Instalar";
            installButton.Bounds = new Rectangle(316, 292, 104, 40);
            installButton.BackColor = Color.FromArgb(225, 29, 46);
            installButton.ForeColor = Color.White;
            installButton.FlatStyle = FlatStyle.Flat;
            installButton.FlatAppearance.BorderSize = 0;
            installButton.Click += delegate { DoInstall(); };
            Controls.Add(installButton);

            Button close = new Button();
            close.Text = "Cerrar";
            close.Bounds = new Rectangle(432, 292, 104, 40);
            close.FlatStyle = FlatStyle.Flat;
            close.Click += delegate { Close(); };
            Controls.Add(close);

            openButton = new Button();
            openButton.Text = "Abrir TURBO DOWNLOADER";
            openButton.Bounds = new Rectangle(24, 292, 220, 40);
            openButton.FlatStyle = FlatStyle.Flat;
            openButton.Enabled = false;
            openButton.Click += delegate
            {
                try
                {
                    Process.Start(new ProcessStartInfo(Path.Combine(pathBox.Text, "Turbo Downloader.exe")) { UseShellExecute = true });
                }
                catch (Exception error)
                {
                    MessageBox.Show(error.Message, "TURBO DOWNLOADER");
                }
            };
            Controls.Add(openButton);

            AcceptButton = installButton;
        }

        private void DoInstall()
        {
            installButton.Enabled = false;
            progress.Visible = true;
            progress.MarqueeAnimationSpeed = 30;
            status.Text = "Instalando…";
            Application.DoEvents();

            int code = Installer.Install(pathBox.Text, desktopBox.Checked, false);

            progress.MarqueeAnimationSpeed = 0;
            progress.Visible = false;
            installButton.Enabled = true;

            if (code == 0)
            {
                status.Text = "Instalado correctamente.";
                openButton.Enabled = true;
            }
            else
            {
                status.Text = "La instalación falló.";
            }
        }
    }

    internal static class InstallerPaths
    {
        public static string DefaultDir
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Turbo Downloader");
            }
        }
    }
}
