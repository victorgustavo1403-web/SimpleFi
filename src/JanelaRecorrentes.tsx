import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { Icone } from "./Icone.tsx";
import { Janela, useAcao } from "./Janela.tsx";
import { formatarCentavos } from "../shared/dinheiro.ts";
import { FREQUENCIAS } from "../shared/recorrencia.ts";
import type { Categoria, Recorrencia } from "../shared/tipos.ts";

interface Props { categorias: Map<string, Categoria>; aoAbrir: (r: Recorrencia) => void; aoFechar: () => void }

const br = (data: string) => data.split("-").reverse().join("/");

export function JanelaRecorrentes({ categorias, aoAbrir, aoFechar }: Props) {
  const [lista, setLista] = useState<Recorrencia[] | null>(null);
  const { erro, setErro } = useAcao();
  useEffect(() => { api.recorrentes().then(setLista, (e: Error) => setErro(e.message)); }, [setErro]);

  return (
    <Janela titulo="Recorrentes" aoEnviar={(e) => e.preventDefault()} aoFechar={aoFechar}>
      {lista?.length === 0 && (
        <p className="form-nota">Nada se repete ainda. Ao criar um lançamento, escolha uma opção em "Repetir".</p>
      )}
      <ul>
        {lista?.map((r) => {
          const c = r.tipo === "transferencia" ? undefined : categorias.get(r.categoriaId);
          const situacao = r.pausada ? "pausado" : r.proxima ? `próximo em ${br(r.proxima)}` : "terminou";
          return (
            <li key={r.id}>
              <button type="button" className="lancamento" onClick={() => aoAbrir(r)}>
                <Icone categoria={c} />
                <span className="lancamento-texto"><b>{r.descricao || (c?.nome ?? "Transferência")}</b><small>{FREQUENCIAS[r.frequencia]}, {situacao}</small></span>
                <span className={`lancamento-valor ${r.tipo}`}>{formatarCentavos(r.valor)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {erro && <p className="erro" role="alert">{erro}</p>}
    </Janela>
  );
}
