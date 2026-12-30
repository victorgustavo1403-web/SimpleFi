// Abre o SimpleFi sem janela preta: liga o servidor, abre o navegador e deixa um icone perto do relogio.
// Compilado pelo montar.ps1 com o compilador que ja vem no Windows (C# 5).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

static class Programa {
  static readonly string Pasta = AppDomain.CurrentDomain.BaseDirectory;
  static readonly string Node = Path.Combine(Pasta, "node.exe");
  static readonly string Porta = Environment.GetEnvironmentVariable("PORTA") ?? "3333";
  static readonly string Endereco = "http://localhost:" + Porta;
  static readonly string Banco = Environment.GetEnvironmentVariable("SIMPLEFI_DB")
    ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SimpleFi", "simplefi.db");
  static readonly string Dados = Path.GetDirectoryName(Banco);
  static Process servidor;
  static bool saindo;

  [STAThread]
  static void Main(string[] args) {
    bool oculto = Array.IndexOf(args, "/oculto") >= 0; // junto com o Windows: nao abre o navegador
    if (Array.IndexOf(args, "/sair") >= 0) { Encerrar("SimpleFi"); Encerrar("node"); return; } // usado pelo instalador

    bool primeiro;
    using (var unico = new Mutex(true, "SimpleFi-" + Porta, out primeiro)) {
      if (!primeiro) { if (Esperar(20)) AbrirTela(); return; }
      Encerrar("node"); // sobra de uma vez em que o programa foi fechado a forca
      if (Responde()) { if (!oculto) AbrirTela(); return; } // outra copia do SimpleFi ja atende aqui

      try { Ligar(); } catch (Exception e) { Avisar(e.Message); return; }
      if (!Esperar(30)) { Desligar(); Avisar("Ele não respondeu a tempo."); return; }
      if (!oculto) AbrirTela();

      var menu = new ContextMenuStrip();
      menu.Items.Add("Abrir o SimpleFi", null, delegate { AbrirTela(); });
      menu.Items.Add("Abrir a pasta dos dados", null, delegate { Process.Start("explorer.exe", "\"" + Dados + "\""); });
      menu.Items.Add("Fechar o SimpleFi", null, delegate { Application.Exit(); });
      using (var icone = new NotifyIcon()) {
        icone.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        icone.Text = "SimpleFi";
        icone.ContextMenuStrip = menu;
        icone.MouseClick += delegate(object o, MouseEventArgs m) { if (m.Button == MouseButtons.Left) AbrirTela(); };
        icone.Visible = true;
        Application.Run();
        icone.Visible = false;
      }
      Desligar();
    }
  }

  static void Ligar() {
    Directory.CreateDirectory(Dados);
    var registro = new StreamWriter(Path.Combine(Dados, "simplefi.log"), false) { AutoFlush = true };
    var p = new ProcessStartInfo(Node, "\"" + Path.Combine(Pasta, "server", "index.mjs") + "\"") {
      UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Pasta,
      RedirectStandardOutput = true, RedirectStandardError = true,
    };
    p.EnvironmentVariables["PORTA"] = Porta;
    p.EnvironmentVariables["SIMPLEFI_DB"] = Banco;
    servidor = new Process { StartInfo = p, EnableRaisingEvents = true };
    DataReceivedEventHandler anotar = delegate(object o, DataReceivedEventArgs l) { if (l.Data != null) lock (registro) registro.WriteLine(l.Data); };
    servidor.OutputDataReceived += anotar;
    servidor.ErrorDataReceived += anotar;
    servidor.Exited += delegate { if (!saindo) { Avisar("Ele parou de funcionar."); Environment.Exit(1); } };
    servidor.Start();
    servidor.BeginOutputReadLine();
    servidor.BeginErrorReadLine();
  }

  static void Desligar() {
    saindo = true;
    try { servidor.Kill(); servidor.WaitForExit(5000); } catch (InvalidOperationException) { }
  }

  /** Fecha so os programas que rodam desta pasta. */
  static void Encerrar(string nome) {
    foreach (var p in Process.GetProcessesByName(nome)) {
      try {
        if (p.Id == Process.GetCurrentProcess().Id) continue;
        if (!p.MainModule.FileName.StartsWith(Pasta, StringComparison.OrdinalIgnoreCase)) continue;
        p.Kill();
        p.WaitForExit(5000);
      } catch (Exception) { } // de outro usuario, ou ja fechou
    }
  }

  static bool Responde() {
    try {
      var pedido = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Porta + "/api/saude");
      pedido.Timeout = 1000;
      pedido.Proxy = null;
      using (var r = new StreamReader(pedido.GetResponse().GetResponseStream())) return r.ReadToEnd().Contains("\"ok\":true");
    } catch (WebException) { return false; }
  }

  static bool Esperar(int segundos) {
    for (int i = 0; i < segundos * 5; i++) { if (Responde()) return true; Thread.Sleep(200); }
    return false;
  }

  static void AbrirTela() { Process.Start(Endereco); }

  static void Avisar(string motivo) {
    MessageBox.Show("O SimpleFi não abriu. " + motivo + "\n\nDetalhes em:\n" + Path.Combine(Dados, "simplefi.log"),
      "SimpleFi", MessageBoxButtons.OK, MessageBoxIcon.Warning);
  }
}
