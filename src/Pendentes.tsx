import { useState } from "react";
import { FormLancamento } from "./FormLancamento.tsx";
import { Icone } from "./Icone.tsx";
import { deslizar } from "./movimento.ts";
import { Rotulo } from "./Rotulo.tsx";
import { fila, usePendentes } from "./fila.ts";
import type { Listas, Pendente } from "./fila.ts";
import { dataLocal, diaMes } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";

/** Formulário de um lançamento que fica no aparelho até haver conexão */
export function FormPendente({ listas, pendente, aoFechar }: { listas: Listas; pendente: Pendente | null; aoFechar: () => void }) {
  return (
    <FormLancamento {...listas} ultimaConta={null} dataInicial={dataLocal()} semConexao
      modo={pendente ? { tipo: "pendente", pendente } : { tipo: "novo" }}
      aoSalvar={async (dados, { parcelas }) => {
        if (pendente) fila.corrigir({ ...pendente, dados, parcelas });
        else fila.guardar({ id: crypto.randomUUID(), dados, parcelas });
        aoFechar();
      }}
      aoExcluir={async () => { fila.tirar(pendente!.id); aoFechar(); }}
      aoFechar={aoFechar} />
  );
}

/** O que ainda não chegou ao computador. Não aparece se não houver nada. */
export function Pendentes({ listas, aoEnviar }: { listas: Listas; aoEnviar?: () => void }) {
  const pendentes = usePendentes();
  const [aberto, setAberto] = useState<Pendente | null>(null);
  return (
    <>
      {pendentes.length > 0 && (
        <section className="cartao contas" aria-labelledby="t-pendentes">
          <div className="cartao-topo">
            <h2 id="t-pendentes">A enviar</h2>
            {aoEnviar && <button type="button" className="link" onClick={aoEnviar}><Rotulo acao="Enviar agora" /></button>}
          </div>
          <p className="form-nota">Estão guardados neste aparelho e entram nos totais depois de enviados.</p>
          <ul ref={deslizar}>
            {pendentes.map((p) => {
              const d = p.dados, c = d.tipo === "transferencia" ? undefined : listas.categorias.find((x) => x.id === d.categoriaId);
              return (
                <li key={p.id}>
                  <button type="button" className="lancamento" title="Corrigir ou excluir" onClick={() => setAberto(p)}>
                    <Icone categoria={c} />
                    <span className="lancamento-texto">
                      <b>{d.descricao || (c?.nome ?? "Transferência")}</b>
                      <small>{diaMes(d.data)}{p.erro && <span className="atrasado"> · Não aceito: {p.erro}</span>}</small>
                    </span>
                    <span className={`lancamento-valor ${d.tipo}`}>
                      {d.tipo === "transferencia" ? "" : d.tipo === "entrada" ? "+ " : "− "}{formatarCentavos(d.valor)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {aberto && <FormPendente key={aberto.id} listas={listas} pendente={aberto} aoFechar={() => setAberto(null)} />}
    </>
  );
}
