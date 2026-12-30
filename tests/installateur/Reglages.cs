// Réglages d'essai de l'installateur : une fausse publication locale, d'autres clés Windows, et la fenêtre qui se photographie et clique seule.
using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
static class Reglages {
    static readonly string sortie = Environment.GetEnvironmentVariable("ESSAI_SORTIE"), cas = Environment.GetEnvironmentVariable("ESSAI_CAS");
    static int n; static bool clique; static string dernier = "";
    public const string Publications = "http://127.0.0.1:8199/", Legal = "http://127.0.0.1:8199/legal/";
    public const string Editeur = "GimoveTv", Programme = "EssaiDestin", AncienProgramme = "EssaiDestin Ancien";
    public const string Cle = "essai-destin-nouveau", AncienneCle = "essai-destin-ancien";
    public static Action<Fenetre, string, string> Etape = delegate(Fenetre f, string t, string d) {
        if (f.Left > -3000) f.Location = new Point(-4000, 0);
        if (t + (d.Contains(" sur ") ? "" : d) == dernier) return; dernier = t + (d.Contains(" sur ") ? "" : d);
        File.AppendAllText(Path.Combine(sortie, cas + ".txt"), t + " | " + d + "\r\n");
        f.BeginInvoke((Action)delegate {
            using (Bitmap b = new Bitmap(f.Width, f.Height)) { f.DrawToBitmap(b, new Rectangle(Point.Empty, b.Size)); b.Save(Path.Combine(sortie, cas + "_" + (++n) + ".png")); }
            if (t.StartsWith("Installation interrompue")) f.Close(); else if (!clique && t.StartsWith("Installer ")) { clique = true; f.Cliquer(); }
        });
    };
}
