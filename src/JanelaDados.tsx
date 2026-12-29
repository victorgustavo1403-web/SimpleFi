import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { Janela, useAcao } from "./Janela.tsx";
import { dataDaParcela } from "../shared/parcelas.ts";
import { dataLocal, dataValida, rotuloDoDia } from "../shared/datas.ts";
import type { Backup } from "../shared/tipos.ts";

interface Props { mes: string; aoRestaurar: (arquivo: string) => Promise<void>; aoFechar: () => void }

const TIPOS = { diario: "automático", manual: "manual", restauracao: "antes de restaurar" };

export function JanelaDados({ mes, aoRestaurar, aoFechar }: Props) {
  const hoje = dataLocal();
  const [de, setDe] = useState(`${mes}-01`);
  const [ate, setAte] = useState(dataDaParcela(`${mes}-31`, 0)); // último dia do mês
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [escolhido, setEscolhido] = useState<Backup | null>(null);
  const { erro, setErro, ocupado, setOcupado, executar } = useAcao();

  useEffect(() => { api.backups().then(setBackups, (e: Error) => setErro(e.message)); }, [setErro]);

  const periodoValido = dataValida(de) && dataValida(ate) && de <= ate;
  const quando = (b: Backup) => `${rotuloDoDia(b.data, hoje)}, ${b.hora}`;

  return (
    <Janela titulo="Backup e exportação" aoEnviar={(e) => e.preventDefault()} aoFechar={aoFechar}>
      <section className="dados" aria-labelledby="t-exportar">
        <h3 id="t-exportar">Exportar para planilha</h3>
        <div className="form-metades">
          <label className="campo"><span>De</span><input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="campo"><span>Até</span><input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        </div>
        {!periodoValido && <p className="form-nota">A data final precisa ser igual ou depois da inicial.</p>}
        <a className="botao contorno" download aria-disabled={!periodoValido}
          href={periodoValido ? `/api/lancamentos.csv?de=${de}&ate=${ate}` : undefined}>Baixar CSV</a>
      </section>

      <section className="dados" aria-labelledby="t-backup">
        <h3 id="t-backup">Backup</h3>
        {escolhido ? (
          <div className="confirmar" role="group" aria-label="Confirmar restauração">
            <p>Voltar aos dados de <b>{quando(escolhido)}</b>? O que foi lançado ou alterado depois disso sai do app.
              O estado atual será salvo antes, e você poderá voltar a ele por esta lista.</p>
            <div className="form-acoes">
              <button type="button" className="botao contorno" onClick={() => setEscolhido(null)}>Cancelar</button>
              <button type="button" className="botao" disabled={ocupado}
                onClick={() => void executar(() => aoRestaurar(escolhido.arquivo))}>Restaurar</button>
            </div>
          </div>
        ) : (
          <>
            <p className="form-nota">O app faz uma cópia por dia e guarda as 30 mais recentes neste computador.</p>
            {backups && !backups.some((b) => b.tipo === "diario" && b.data === hoje) && (
              <p className="erro">O backup automático de hoje não foi feito. Faça um agora.</p>
            )}
            <ul className="backups">
              {backups?.map((b) => (
                <li key={b.arquivo}>
                  <span>{quando(b)} <small>{TIPOS[b.tipo]}</small></span>
                  <button type="button" className="link" aria-label={`Restaurar backup de ${quando(b)}, ${TIPOS[b.tipo]}`}
                    onClick={() => { setErro(""); setEscolhido(b); }}>Restaurar</button>
                </li>
              ))}
            </ul>
            <button type="button" className="botao contorno" disabled={ocupado}
              onClick={() => void executar(async () => {
                await api.fazerBackup();
                setBackups(await api.backups());
                setOcupado(false);
              })}>Fazer backup agora</button>
          </>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
      </section>
    </Janela>
  );
}
