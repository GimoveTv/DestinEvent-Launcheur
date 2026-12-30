// Un seul faux programme, qui joue le paquet, le launcher ou le désinstalleur selon le nom de son fichier.
using System;
using System.IO;
using System.Reflection;
using System.Threading;
using Microsoft.Win32;
static class Faux {
    const string U = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\";
    static int Main(string[] a) {
        string moi = Assembly.GetExecutingAssembly().Location, nom = Path.GetFileNameWithoutExtension(moi), sortie = Environment.GetEnvironmentVariable("ESSAI_SORTIE"), cas = Environment.GetEnvironmentVariable("ESSAI_CAS");
        File.AppendAllText(Path.Combine(sortie, cas + ".txt"), "> " + nom + " " + string.Join(" ", a) + "\r\n");
        if (nom.StartsWith("Paquet")) {
            string d = Path.Combine(sortie, "installe"); Directory.CreateDirectory(d); File.Copy(moi, Path.Combine(d, "EssaiDestin.exe"), true);
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(U + "essai-destin-nouveau")) { k.SetValue("Publisher", "GimoveTv"); k.SetValue("DisplayVersion", nom.Substring(7)); }
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(@"Software\essai-destin-nouveau")) k.SetValue("InstallLocation", d);
        } else if (nom == "Desinstaller") Registry.CurrentUser.DeleteSubKeyTree(U + "essai-destin-ancien", false);
        else if (a.Length > 0 && a[0] == "tenir") Thread.Sleep(5000);
        return 0;
    }
}
