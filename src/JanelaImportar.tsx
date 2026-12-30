import { useState } from "react";
import type { ChangeEvent } from "react";
import { api } from "./api.ts";
import { Janela, useAcao } from "./Janela.tsx";
import { Rotulo } from "./Rotulo.tsx";
import { Seletor } from "./Seletor.tsx";
import { diaMes } from "../shared/datas.ts";
import { formatarCentavos } from "../shared/dinheiro.ts";
import { lerExtrato } from "../shared/extrato.ts";
import type { Categoria, Conta, ItemConferido, ResultadoImportacao } from "../shared/tipos.ts";

interface Props {
  categorias: Categoria[];
  /** Só as contas ativas */
  contas: Conta[];
  aoImportar: (r: ResultadoImportacao) => Promise<void>;
  aoFechar: () => void;
}

type Linha = ItemConferido & { marcado: boolean };
const AVISOS = { novo: "", importado: "Já importado", parecido: "Parece já lançado" };

/** Bancos brasileiros ainda usam a codificação antiga, que quebraria os acentos */
function decodificar(bytes: ArrayBuffer): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

export function JanelaImportar({ categorias, contas, aoImportar, aoFechar }: Props) {
  const [contaId, setContaId] = useState(contas[0]?.id ?? "");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const { erro, ocupado, setOcupado, executar } = useAcao();
  const marcadas = linhas?.filter((l) => l.marcado) ?? [];

  function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (arquivo) void executar(async () => {
      if (arquivo.size > 3_000_000) throw new Error("O arquivo é grande demais. Baixe um período menor.");
      const itens = await api.conferirExtrato(contaId, lerExtrato(decodificar(await arquivo.arrayBuffer())));
      setLinhas(itens.map((i) => ({ ...i, marcado: i.situacao === "novo" })));
      setOcupado(false);
    });
  }
  const mudar = (chave: string, m: Partial<Linha>) => setLinhas((ls) => ls!.map((l) => l.chave === chave ? { ...l, ...m } : l));

  return (
    <Janela titulo="Importar extrato" larga aoFechar={aoFechar}
      aoEnviar={(e) => { e.preventDefault(); if (marcadas.length && !ocupado) void executar(async () => aoImportar(await api.importarExtrato(contaId, marcadas))); }}>
      {!linhas ? (
        <>
          <p className="form-nota">Baixe o extrato no site ou no app do banco, em OFX ou CSV. PDF não serve. Você confere tudo antes de importar.</p>
          <Seletor rotulo="Conta do extrato" valor={contaId} aoMudar={setContaId} opcoes={contas.map((c) => ({ valor: c.id, rotulo: c.nome }))} />
          <label className="botao arquivo">
            <input type="file" disabled={ocupado} onChange={escolher} /><Rotulo acao="Escolher arquivo">{ocupado ? "Lendo o arquivo…" : "Escolher arquivo"}</Rotulo>
          </label>
        </>
      ) : (
        <>
          <p className="form-nota">
            {linhas.length === 1 ? "1 movimentação" : `${linhas.length} movimentações`} no arquivo. Confira a categoria e desmarque o que não quiser. O que já está no app vem desmarcado.
          </p>
          <ul className="extrato" aria-label="Movimentações do extrato">
            {linhas.map((l) => {
              const entra = l.valor > 0, nome = `${l.descricao || "sem descrição"}, ${diaMes(l.data)}, ${formatarCentavos(Math.abs(l.valor))}`;
              return (
                <li key={l.chave} className={l.marcado ? undefined : "desmarcado"}>
                  <label>
                    <input type="checkbox" checked={l.marcado} disabled={l.situacao === "importado"} aria-label={`Importar ${nome}`}
                      onChange={(e) => mudar(l.chave, { marcado: e.target.checked })} />
                    <span className="lancamento-texto">
                      <b>{l.descricao || "Sem descrição"}</b>
                      <small>{diaMes(l.data)}{AVISOS[l.situacao] && ` · ${AVISOS[l.situacao]}`}</small>
                    </span>
                    <span className={`lancamento-valor ${entra ? "entrada" : "saida"}`}>{entra ? "+ " : "− "}{formatarCentavos(Math.abs(l.valor))}</span>
                  </label>
                  {l.situacao !== "importado" && (
                    <select value={l.destino} disabled={!l.marcado} aria-label={`Categoria de ${nome}`} onChange={(e) => mudar(l.chave, { destino: e.target.value })}>
                      <optgroup label="Categoria">
                        {categorias.filter((c) => !c.arquivada && c.tipo === (entra ? "entrada" : "saida")).map((c) => <option key={c.id} value={`c:${c.id}`}>{c.nome}</option>)}
                      </optgroup>
                      {contas.length > 1 && (
                        <optgroup label="Transferência">
                          {contas.filter((c) => c.id !== contaId).map((c) => <option key={c.id} value={`t:${c.id}`}>{entra ? "Veio de" : "Foi para"} {c.nome}</option>)}
                        </optgroup>
                      )}
                    </select>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {linhas && (
        <div className="form-acoes">
          <button type="button" className="botao contorno" disabled={ocupado} onClick={() => setLinhas(null)}><Rotulo acao="Voltar" /></button>
          <button type="submit" className="botao" disabled={ocupado || !marcadas.length}><Rotulo acao="Importar">Importar {marcadas.length}</Rotulo></button>
        </div>
      )}
    </Janela>
  );
}
