import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, BLOQUEADO } from "./api.ts";
import { App } from "./App.tsx";
import { Escultura, Lente } from "./Cenario.tsx";
import { listas, usePendentes } from "./fila.ts";
import { FormPendente, Pendentes } from "./Pendentes.tsx";
import { useAcao } from "./Janela.tsx";
import { Rotulo } from "./Rotulo.tsx";
import { Logo, Nome } from "./Logo.tsx";

/** Primeira tela: confere se o computador responde e, com PIN ativo, só mostra o app depois dele. */
export function Porta() {
  const [estado, setEstado] = useState<"abrindo" | "aberta" | "pin" | "desligado">("abrindo");

  const conferir = useCallback(() => {
    api.pin().then((p) => {
      try { localStorage.setItem("simplefi-pin", p.ativo ? "1" : ""); } catch { /* sem armazenamento */ }
      setEstado(p.liberado ? "aberta" : "pin");
    }, () => setEstado("desligado"));
  }, []);

  useEffect(() => {
    conferir();
    const bloquear = () => setEstado("pin");
    window.addEventListener(BLOQUEADO, bloquear);
    return () => window.removeEventListener(BLOQUEADO, bloquear);
  }, [conferir]);

  if (estado === "aberta") return <><Lente /><App /></>;
  if (estado === "abrindo") return null;
  return (
    <main className="porta">
      <Lente />
      <Escultura />
      <div className="cartao">
        <div className="porta-marca"><Logo /><Nome /></div>
        {estado === "desligado" ? <SemConexao aoTentar={conferir} /> : <PedirPin aoEntrar={() => setEstado("aberta")} />}
      </div>
    </main>
  );
}

/** O computador não responde: dá para lançar, e o app volta sozinho quando ele responder. */
function SemConexao({ aoTentar }: { aoTentar: () => void }) {
  const [guardadas] = useState(listas.ler);
  const [lancando, setLancando] = useState(false);
  const pendentes = usePendentes();
  // Com PIN ativo, os valores não aparecem antes dele
  const comPin = (() => { try { return Boolean(localStorage.getItem("simplefi-pin")); } catch { return false; } })();

  useEffect(() => {
    const tentar = () => { if (!document.querySelector("dialog[open]")) aoTentar(); };
    const t = setInterval(tentar, 15_000);
    window.addEventListener("online", tentar);
    return () => { clearInterval(t); window.removeEventListener("online", tentar); };
  }, [aoTentar]);

  return (
    <>
      <h1>Computador fora do ar</h1>
      <p>O SimpleFi não respondeu. Veja se o computador está ligado, sem suspender, e com o SimpleFi aberto.</p>
      <p>No celular, confira também se o Tailscale está conectado.</p>
      {guardadas && !comPin && <Pendentes listas={guardadas} />}
      {(comPin || !guardadas) && pendentes.length > 0 && (
        <p role="status">{pendentes.length === 1 ? "1 lançamento espera" : `${pendentes.length} lançamentos esperam`} para ser enviado{pendentes.length > 1 && "s"}.</p>
      )}
      {guardadas && <button className="botao" onClick={() => setLancando(true)}><Rotulo acao="Lançar assim mesmo" /></button>}
      <button className={guardadas ? "botao contorno" : "botao"} onClick={aoTentar}><Rotulo acao="Tentar de novo" /></button>
      {guardadas && lancando && <FormPendente listas={guardadas} pendente={null} aoFechar={() => setLancando(false)} />}
    </>
  );
}

function PedirPin({ aoEntrar }: { aoEntrar: () => void }) {
  const [pin, setPin] = useState("");
  const { erro, ocupado, executar } = useAcao();
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!ocupado && pin) void executar(async () => {
      try { await api.entrar(pin); } catch (falha) { setPin(""); throw falha; }
      aoEntrar();
    });
  }
  return (
    <form onSubmit={enviar}>
      <h1>Digite seu PIN</h1>
      <label className="campo campo-valor">
        <span>PIN</span>
        <input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button className="botao" disabled={ocupado || !pin}><Rotulo acao="Entrar" /></button>
    </form>
  );
}
