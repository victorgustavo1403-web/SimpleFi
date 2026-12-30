import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { useAcao } from "./Janela.tsx";
import { Rotulo } from "./Rotulo.tsx";

export function SecaoPin() {
  const [ativo, setAtivo] = useState<boolean | null>(null);
  const [atual, setAtual] = useState("");
  const [novo, setNovo] = useState("");
  const [feito, setFeito] = useState("");
  const { erro, setErro, ocupado, setOcupado, executar } = useAcao();
  useEffect(() => { api.pin().then((p) => setAtivo(p.ativo), (e: Error) => setErro(e.message)); }, [setErro]);

  const mudar = (valor: string | null) => void executar(async () => {
    setFeito("");
    await api.mudarPin(atual, valor);
    setAtivo(valor !== null);
    setAtual("");
    setNovo("");
    setOcupado(false);
    setFeito(valor === null ? "PIN removido." : "PIN salvo. Os outros aparelhos vão pedir o novo.");
  });
  const campo = (rotulo: string, valor: string, mudou: (v: string) => void) => (
    <label className="campo"><span>{rotulo}</span>
      <input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={valor} onChange={(e) => mudou(e.target.value)} />
    </label>
  );

  return (
    <section className="dados" aria-labelledby="t-pin">
      <h3 id="t-pin">PIN ao abrir</h3>
      <p className="form-nota">{ativo ? "Ativo. O app pede o PIN ao abrir e depois de 30 minutos sem uso." : "Opcional. Use de 4 a 8 números."}</p>
      {ativo !== null && (
        <>
          <div className={ativo ? "form-metades" : undefined}>
            {ativo && campo("PIN atual", atual, setAtual)}
            {campo(ativo ? "PIN novo" : "PIN", novo, setNovo)}
          </div>
          <div className="form-acoes">
            {ativo && <button type="button" className="botao contorno" disabled={ocupado || !atual} onClick={() => mudar(null)}><Rotulo acao="Remover PIN" /></button>}
            <button type="button" className="botao contorno" disabled={ocupado || !novo || (ativo && !atual)} onClick={() => mudar(novo)}><Rotulo acao={ativo ? "Trocar PIN" : "Ativar PIN"} /></button>
          </div>
        </>
      )}
      {feito && <p className="form-nota" role="status">{feito}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </section>
  );
}
