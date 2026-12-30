// Installateur unique de DestinEvent. Il ne contient aucune version : il lit la dernière publiée sur GitHub,
// puis installe, met à jour ou ouvre le launcher. Il n'a donc pas à être recompilé quand le launcher change.
// Écrit pour le compilateur C# fourni avec Windows (C# 5). Pour le refaire : npm run installateur
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

/// <summary>Une erreur déjà écrite pour la personne qui installe.</summary>
class Souci : Exception { public Souci(string m) : base(m) { } }

class Version2 { public Version Numero; public string Fichier, Empreinte; public long Taille; }

class Installe
{
    public Version Numero; public string Dossier, Desinstaller; public bool PourTous;
    public string Programme(string nom) { return Dossier == null ? null : Path.Combine(Dossier, nom + ".exe"); }

    public static Installe Chercher(string cle)
    {
        foreach (RegistryHive ruche in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
            using (RegistryKey racine = RegistryKey.OpenBaseKey(ruche, RegistryView.Registry64))
            using (RegistryKey d = racine.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + cle))
            using (RegistryKey i = racine.OpenSubKey(@"Software\" + cle))
            {
                Version v;
                if (d == null || (string)d.GetValue("Publisher") != Reglages.Editeur || !Version.TryParse(d.GetValue("DisplayVersion") as string, out v)) continue;
                return new Installe { Numero = v, Dossier = i == null ? null : i.GetValue("InstallLocation") as string, Desinstaller = d.GetValue("QuietUninstallString") as string, PourTous = ruche == RegistryHive.LocalMachine };
            }
        return null;
    }
}

static class Reseau
{
    static HttpWebRequest Demande(string adresse)
    {
        HttpWebRequest r = (HttpWebRequest)WebRequest.Create(adresse);
        r.UserAgent = "DestinEvent-Installateur"; r.Timeout = 20000; r.ReadWriteTimeout = 30000;
        return r;
    }

    /// <summary>latest.yml est écrit par la compilation du launcher : numéro, nom du fichier, taille et empreinte SHA-512.</summary>
    public static Version2 Derniere()
    {
        string t;
        HttpWebRequest r = Demande(Reglages.Publications + "latest.yml"); r.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
        using (WebResponse rep = r.GetResponse()) using (StreamReader l = new StreamReader(rep.GetResponseStream())) t = l.ReadToEnd();
        Match v = Regex.Match(t, @"^version: *([\d.]+)\s*$", RegexOptions.Multiline), f = Regex.Match(t, @"^path: *([\w.-]+\.exe)\s*$", RegexOptions.Multiline);
        Match e = Regex.Match(t, @"^sha512: *([A-Za-z0-9+/=]{88})\s*$", RegexOptions.Multiline), n = Regex.Match(t, @"^ +size: *(\d+)\s*$", RegexOptions.Multiline);
        Version numero;
        if (!v.Success || !f.Success || !e.Success || !n.Success || !Version.TryParse(v.Groups[1].Value, out numero)) throw new Souci("La dernière version publiée est illisible. Réessayez dans quelques minutes.");
        return new Version2 { Numero = numero, Fichier = f.Groups[1].Value, Empreinte = e.Groups[1].Value, Taille = long.Parse(n.Groups[1].Value) };
    }

    /// <summary>Reprend là où le téléchargement s'était arrêté.</summary>
    public static void Telecharger(Version2 v, string cible, Action<long, double> avancer, Func<bool> arret)
    {
        for (int essai = 1; ; essai++)
        {
            try
            {
                long deja = File.Exists(cible) ? new FileInfo(cible).Length : 0;
                if (deja > v.Taille) { File.Delete(cible); deja = 0; }
                if (deja == v.Taille) return;
                HttpWebRequest r = Demande(Reglages.Publications + v.Fichier);
                if (deja > 0) r.AddRange(deja);
                using (HttpWebResponse rep = (HttpWebResponse)r.GetResponse())
                using (Stream s = rep.GetResponseStream())
                {
                    if (rep.StatusCode != HttpStatusCode.PartialContent) deja = 0;
                    using (FileStream f = new FileStream(cible, deja > 0 ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        byte[] bloc = new byte[131072]; int lu; long depart = deja, vu = 0; Stopwatch h = Stopwatch.StartNew();
                        while ((lu = s.Read(bloc, 0, bloc.Length)) > 0)
                        {
                            if (arret()) return;
                            f.Write(bloc, 0, lu); deja += lu;
                            if (deja > v.Taille) throw new IOException("Fichier plus grand que prévu");
                            if (h.ElapsedMilliseconds - vu > 120) { vu = h.ElapsedMilliseconds; avancer(deja, (deja - depart) / h.Elapsed.TotalSeconds); }
                        }
                    }
                }
                if (deja == v.Taille) { avancer(deja, 0); return; }
                throw new IOException("Téléchargement coupé");
            }
            catch (Exception) { if (essai == 4) throw; Thread.Sleep(1500 * essai); }
        }
    }
}

/// <summary>Le bouton penché du launcher.</summary>
class BoutonPenche : Button
{
    bool dessus;
    public BoutonPenche() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true); BackColor = Color.Transparent; Cursor = Cursors.Hand; }
    protected override void OnMouseEnter(EventArgs e) { dessus = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { dessus = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        InvokePaintBackground(this, e);
        Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAlias;
        float b = Height / 15f, p = Height * .25f, w = Width - b, h = Height - b;
        PointF[] f = { new PointF(p + b, b), new PointF(w, b), new PointF(w - p, h), new PointF(b, h) };
        using (Brush fond = new SolidBrush(dessus ? Color.White : Couleurs.Dragee)) g.FillPolygon(fond, f);
        using (Pen bord = new Pen(Focused && ShowFocusCues ? Couleurs.Cyan : Couleurs.Rose, b)) { bord.LineJoin = LineJoin.Round; g.DrawPolygon(bord, f); }
        using (Brush t = new SolidBrush(Color.FromArgb(61, 5, 39))) using (StringFormat c = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) g.DrawString(Text, Font, t, new RectangleF(0, Height * .04f, Width, Height), c);
    }
}

class Croix : Button
{
    public Croix() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true); BackColor = Color.Transparent; AccessibleName = "Fermer"; }
    protected override void OnPaint(PaintEventArgs e)
    {
        InvokePaintBackground(this, e); e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        float a = Height * .34f, x = (Width - Height) / 2f;
        using (Pen s = new Pen(!Enabled ? Color.FromArgb(70, 60, 72) : Focused && ShowFocusCues ? Couleurs.Cyan : Couleurs.Gris, Height / 20f)) { e.Graphics.DrawLine(s, x + a, a, x + Height - a, Height - a); e.Graphics.DrawLine(s, x + Height - a, a, x + a, Height - a); }
    }
}

class Jauge : Control
{
    double part = -1; int pas;
    public Jauge() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true); BackColor = Color.Transparent; AccessibleRole = AccessibleRole.ProgressBar; }
    /// <summary>Entre 0 et 1, ou -1 quand la durée est inconnue.</summary>
    public double Part { set { part = value; AccessibleName = value < 0 ? "En cours" : (int)(value * 100) + " %"; Invalidate(); } }
    public void Battre() { if (part < 0 && Visible) { pas = (pas + 2) % 200; Invalidate(); } }
    static GraphicsPath Gelule(float x, float w, float h) { GraphicsPath p = new GraphicsPath(); p.AddArc(x, 0, h, h, 90, 180); p.AddArc(x + w - h, 0, h, h, 270, 180); p.CloseFigure(); return p; }
    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias; float w = Width - 1, h = Height - 1, l = part < 0 ? w * .3f : Math.Max(h, (float)(w * Math.Min(1, part)));
        float x = part < 0 ? (w - l) * (pas < 100 ? pas : 200 - pas) / 100f : 0;
        using (GraphicsPath f = Gelule(0, w, h)) using (Brush b = new SolidBrush(Color.FromArgb(150, 0, 0, 0))) e.Graphics.FillPath(b, f);
        using (GraphicsPath f = Gelule(x, l, h)) using (Brush b = new SolidBrush(Couleurs.Rose)) e.Graphics.FillPath(b, f);
    }
}

/// <summary>Les couleurs du launcher.</summary>
static class Couleurs
{
    public static readonly Color Nuit = Color.FromArgb(12, 7, 16), Os = Color.FromArgb(253, 241, 248), Gris = Color.FromArgb(189, 170, 187), Rose = Color.FromArgb(255, 31, 162), Dragee = Color.FromArgb(255, 211, 236), Cyan = Color.FromArgb(143, 226, 239), Alerte = Color.FromArgb(255, 141, 143);
}

class Fenetre : Form
{
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
    [DllImport("gdi32.dll")] static extern IntPtr AddFontMemResourceEx(IntPtr p, uint n, IntPtr r, ref uint c);

    readonly PrivateFontCollection polices = new PrivateFontCollection();
    readonly float e;
    readonly Label titre, detail; readonly LinkLabel liens; readonly Jauge jauge; readonly BoutonPenche bouton; readonly Croix croix;
    readonly System.Windows.Forms.Timer battement = new System.Windows.Forms.Timer { Interval = 30 };
    volatile bool arret, verrou; Action surClic;

    static byte[] Ressource(string nom) { using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(nom)) using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); } }
    int P(float v) { return (int)Math.Round(v * e); }

    public Fenetre()
    {
        using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) e = g.DpiX / 96f;
        byte[] o = Ressource("titre.ttf"); IntPtr m = Marshal.AllocCoTaskMem(o.Length); Marshal.Copy(o, 0, m, o.Length);
        uint n = 0; AddFontMemResourceEx(m, (uint)o.Length, IntPtr.Zero, ref n); polices.AddMemoryFont(m, o.Length);
        FontFamily famille = polices.Families[0];

        Text = "Installation de DestinEvent"; FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen; AutoScaleMode = AutoScaleMode.None;
        ClientSize = new Size(P(660), P(430)); DoubleBuffered = true; BackColor = Couleurs.Nuit; ForeColor = Couleurs.Os; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackgroundImage = Decor(); BackgroundImageLayout = ImageLayout.None;

        titre = new Label { BackColor = Color.Transparent, UseCompatibleTextRendering = true, Font = new Font(famille, P(25), FontStyle.Bold | FontStyle.Italic, GraphicsUnit.Pixel), TextAlign = ContentAlignment.MiddleCenter, Bounds = new Rectangle(P(30), P(230), P(600), P(38)) };
        detail = new Label { BackColor = Color.Transparent, ForeColor = Couleurs.Gris, Font = new Font("Segoe UI", P(14), GraphicsUnit.Pixel), TextAlign = ContentAlignment.TopCenter, Bounds = new Rectangle(P(60), P(270), P(540), P(44)) };
        jauge = new Jauge { Bounds = new Rectangle(P(110), P(330), P(440), P(11)) };
        bouton = new BoutonPenche { Font = new Font(famille, P(25), FontStyle.Bold | FontStyle.Italic, GraphicsUnit.Pixel), Bounds = new Rectangle(P(215), P(317), P(230), P(56)) };
        croix = new Croix { Bounds = new Rectangle(P(612), 0, P(48), P(40)) };
        liens = new LinkLabel { BackColor = Color.Transparent, LinkColor = Couleurs.Dragee, ActiveLinkColor = Color.White, ForeColor = Couleurs.Gris, Font = new Font("Segoe UI", P(12), GraphicsUnit.Pixel), TextAlign = ContentAlignment.MiddleCenter, Bounds = new Rectangle(P(30), P(392), P(600), P(24)), Text = "Conditions d'utilisation et confidentialité. Projet non affilié à Mojang ni à Microsoft." };
        liens.LinkArea = new LinkArea(0, 43); liens.LinkClicked += delegate { Process.Start(Reglages.Legal); };
        bouton.Click += delegate { if (surClic != null) surClic(); }; croix.Click += delegate { Close(); };
        Controls.AddRange(new Control[] { titre, detail, jauge, bouton, liens, croix });
        foreach (Control c in new Control[] { this, titre, detail }) c.MouseDown += delegate(object s, MouseEventArgs a) { if (a.Button == MouseButtons.Left) { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); } };
        battement.Tick += delegate { jauge.Battre(); }; battement.Start();
        Shown += delegate { Lancer(false); };
        FormClosing += delegate(object s, FormClosingEventArgs a) { if (verrou && a.CloseReason == CloseReason.UserClosing) a.Cancel = true; else arret = true; };
        KeyPreview = true; KeyDown += delegate(object s, KeyEventArgs a) { if (a.KeyCode == Keys.Escape) Close(); };
    }

    Bitmap Decor()
    {
        Bitmap b = new Bitmap(ClientSize.Width, ClientSize.Height); Rectangle tout = new Rectangle(Point.Empty, b.Size);
        using (Graphics g = Graphics.FromImage(b)) using (Image fond = Image.FromStream(new MemoryStream(Ressource("fond.png")))) using (Image logo = Image.FromStream(new MemoryStream(Ressource("logo.png"))))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            int l = tout.Height * fond.Width / fond.Height; g.DrawImage(fond, (tout.Width - l) / 2, 0, l, tout.Height);
            using (Brush v = new LinearGradientBrush(tout, Color.FromArgb(70, Couleurs.Nuit), Color.FromArgb(250, Couleurs.Nuit), 90f)) g.FillRectangle(v, tout);
            int w = P(350), h = w * logo.Height / logo.Width; g.DrawImage(logo, (tout.Width - w) / 2, P(32), w, h);
            using (Pen p = new Pen(Color.FromArgb(110, Couleurs.Rose))) g.DrawRectangle(p, 0, 0, tout.Width - 1, tout.Height - 1);
        }
        return b;
    }

    // ---- Affichage, depuis n'importe quel fil ----
    void Dans(Action a) { if (IsDisposed) return; try { if (InvokeRequired) Invoke(a); else a(); } catch (ObjectDisposedException) { } catch (InvalidOperationException) { } }
    void Montrer(string t, string d, double part) { Dans(delegate { Poser(t, d, Couleurs.Os); bouton.Visible = false; jauge.Visible = true; jauge.Part = part; }); }
    void Demander(string t, string d, string texte, Color couleur, Action a) { Dans(delegate { Poser(t, d, couleur); jauge.Visible = false; bouton.Text = texte; bouton.Visible = true; surClic = a; bouton.Select(); }); }
    void Poser(string t, string d, Color c) { titre.Text = t; detail.Text = d; titre.ForeColor = c; if (Reglages.Etape != null) Reglages.Etape(this, t, d); }
    public void Cliquer() { if (bouton.Visible && surClic != null) surClic(); }
    void Lancer(bool accord) { surClic = null; new Thread(delegate() { try { Travailler(accord); } catch (Exception x) { verrou = false; if (!arret) Demander("Installation interrompue", Expliquer(x), "RÉESSAYER", Couleurs.Alerte, delegate { Lancer(accord); }); } }) { IsBackground = true }.Start(); }

    static string Expliquer(Exception x)
    {
        if (x is Souci) return x.Message;
        WebException w = x as WebException; HttpWebResponse r = w == null ? null : w.Response as HttpWebResponse;
        if (r != null) return "GitHub a répondu « " + (int)r.StatusCode + " ». Réessayez dans quelques minutes.";
        if (w != null || x is IOException && x.InnerException != null) return "GitHub ne répond pas. Vérifiez votre connexion, puis réessayez.";
        return x.Message;
    }
    static string Mo(long o) { return (o / 1e6).ToString("0") + " Mo"; }

    // ---- Le travail ----
    void Travailler(bool accord)
    {
        Montrer("Recherche de la dernière version", "", -1);
        Installe ici = Installe.Chercher(Reglages.Cle), vieux = Installe.Chercher(Reglages.AncienneCle);
        if (ici != null && !File.Exists(ici.Programme(Reglages.Programme) ?? "")) ici = null; // désinstallé à la main : on réinstalle
        Version2 v;
        try { v = Reseau.Derniere(); }
        catch (WebException) { if (ici == null) throw; Ouvrir(ici, "GitHub ne répond pas", "Ouverture de la version installée, " + ici.Numero + "."); return; }

        if (ici != null && ici.Numero >= v.Numero) { Retirer(vieux); Ouvrir(ici, "DestinEvent est à jour", "Version " + ici.Numero + ". Le launcher s'ouvre."); return; }
        // Une ancienne version se met à jour sans rien demander ; une première installation attend l'accord.
        if (ici == null && vieux == null && !accord)
        {
            Demander("Installer DestinEvent " + v.Numero, "Minecraft, Java et les mods s'installent ensuite tout seuls. " + Mo(v.Taille) + " à télécharger.", "INSTALLER", Couleurs.Os, delegate { Lancer(true); });
            return;
        }
        string nom = ici != null ? "Mise à jour " + ici.Numero + " vers " + v.Numero : vieux != null ? "Mise à jour " + vieux.Numero + " vers " + v.Numero : "Installation de DestinEvent " + v.Numero;
        string dossier = Path.Combine(Path.GetTempPath(), Reglages.Programme + "-installation"), paquet = Path.Combine(dossier, v.Fichier);
        Directory.CreateDirectory(dossier);
        foreach (string f in Directory.GetFiles(dossier, "*.exe")) if (f != paquet) File.Delete(f); // restes d'une autre version
        if (new DriveInfo(Path.GetPathRoot(dossier)).AvailableFreeSpace < 1000000000) throw new Souci("Il faut au moins 1 Go libre sur le disque. Faites de la place, puis réessayez.");

        Montrer(nom, "Téléchargement", 0);
        Reseau.Telecharger(v, paquet, delegate(long o, double vitesse) { Montrer(nom, Mo(o) + " sur " + Mo(v.Taille) + (vitesse > 0 ? ", " + (vitesse / 1e6).ToString("0.0") + " Mo/s" : ""), (double)o / v.Taille); }, delegate { return arret; });
        if (arret) return;

        Montrer(nom, "Vérification du fichier", -1);
        // Le fichier reste ouvert jusqu'à la fin : personne ne peut l'échanger après la vérification.
        using (FileStream f = new FileStream(paquet, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            string empreinte; using (SHA512 h = SHA512.Create()) empreinte = Convert.ToBase64String(h.ComputeHash(f));
            if (empreinte != v.Empreinte) { f.Close(); File.Delete(paquet); throw new Souci("Le fichier reçu ne correspond pas à celui publié. Il a été effacé, réessayez."); }
            while (Ouvert()) { if (arret) return; Montrer("Fermez DestinEvent pour continuer", "La mise à jour reprendra toute seule dès que le launcher sera fermé.", -1); Thread.Sleep(700); }

            verrou = true; Dans(delegate { croix.Enabled = false; });
            Montrer(nom, "Installation, encore quelques secondes", -1);
            bool tous = ici != null && ici.PourTous;
            ProcessStartInfo p = new ProcessStartInfo(paquet, "/S" + (ici != null ? " --updated" : "") + (tous ? " /allusers" : "")) { UseShellExecute = true, Verb = tous ? "runas" : "" };
            int code; using (Process i = Process.Start(p)) { i.WaitForExit(); code = i.ExitCode; }
            Installe apres = Installe.Chercher(Reglages.Cle);
            if (code != 0 || apres == null || apres.Numero < v.Numero || !File.Exists(apres.Programme(Reglages.Programme) ?? "")) throw new Souci("Windows n'a pas pu installer le launcher (code " + code + "). Vérifiez que l'antivirus ne le bloque pas, puis réessayez.");
            ici = apres;
        }
        try { Directory.Delete(dossier, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        Retirer(vieux);
        Ouvrir(ici, "DestinEvent " + ici.Numero + " est prêt", "Le launcher s'ouvre.");
    }

    static bool Ouvert()
    {
        foreach (string n in new[] { Reglages.Programme, Reglages.AncienProgramme }) { Process[] l = Process.GetProcessesByName(n); foreach (Process p in l) p.Dispose(); if (l.Length > 0) return true; }
        return false;
    }

    /// <summary>L'ancien « DestinEvent Launcher » s'installait à part et ne recevait plus rien : son propre désinstalleur l'enlève. Les données du jeu restent.</summary>
    static void Retirer(Installe vieux)
    {
        if (vieux == null || vieux.PourTous || vieux.Desinstaller == null) return;
        Match m = Regex.Match(vieux.Desinstaller, "^\"([^\"]+)\" *(.*)$");
        if (m.Success && File.Exists(m.Groups[1].Value)) using (Process p = Process.Start(new ProcessStartInfo(m.Groups[1].Value, m.Groups[2].Value) { UseShellExecute = false })) p.WaitForExit(60000);
    }

    void Ouvrir(Installe i, string t, string d)
    {
        Montrer(t, d, 1);
        using (Process p = Process.Start(new ProcessStartInfo(i.Programme(Reglages.Programme)) { UseShellExecute = true, WorkingDirectory = i.Dossier })) { }
        Thread.Sleep(1800); verrou = false; Dans(Close);
    }
}

static class Depart
{
    [STAThread]
    static void Main()
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls | (SecurityProtocolType)3072; // TLS 1.2, exigé par GitHub
        bool seul;
        using (new Mutex(true, "Local\\" + Reglages.Programme + "-Installateur", out seul)) { if (!seul) return; Application.EnableVisualStyles(); Application.Run(new Fenetre()); }
    }
}
