import { useState } from "react";
import type { FormEvent } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp } from "lucide-react";
import { deslizar } from "./movimento.ts";
import { Rotulo } from "./Rotulo.tsx";
import { api } from "./api.ts";
import { Icone, pintar } from "./Icone.tsx";
import { Janela, useAcao } from "./Janela.tsx";
import { centavosParaCampo, formatarCentavos, lerValor } from "../shared/dinheiro.ts";
import { CORES, ICONES } from "../shared/categorias.ts";
import type { Cor, NomeIcone } from "../shared/categorias.ts";
import { esquemaCategoria } from "../shared/tipos.ts";
import type { Categoria } from "../shared/tipos.ts";

interface Props {
  categorias: Categoria[];
  /** Busca de novo a lista de categorias */
  aoMudar: () => Promise<void>;
  aoFechar: () => void;
}

export function JanelaCategorias({ categorias, aoMudar, aoFechar }: Props) {
  const [tipo, setTipo] = useState<Categoria["tipo"]>("saida");
  const [form, setForm] = useState<{ editando: Categoria | null } | null>(null);
  const { erro, ocupado, setOcupado, executar } = useAcao();
  const doTipo = categorias.filter((c) => c.tipo === tipo);
  const ativas = doTipo.filter((c) => !c.arquivada);
  const arquivadas = doTipo.filter((c) => c.arquivada);

  if (form) {
    return <FormCategoria key={form.editando?.id ?? "nova"} tipo={tipo} editando={form.editando}
      aoConcluir={async () => { await aoMudar(); setForm(null); }} aoVoltar={() => setForm(null)} aoFechar={aoFechar} />;
  }

  const mover = (c: Categoria, passo: 1 | -1) => void executar(async () => {
    await api.moverCategoria(c.id, passo);
    await aoMudar();
    setOcupado(false);
  });
  const item = (c: Categoria) => (
    <button type="button" className="lancamento" onClick={() => setForm({ editando: c })}>
      <Icone categoria={c} /><span className="lancamento-texto"><b>{c.nome}</b>{c.limite && <small>Limite de {formatarCentavos(c.limite)} por mês</small>}</span>
    </button>
  );

  return (
    <Janela titulo="Categorias" aoEnviar={(e) => e.preventDefault()} aoFechar={aoFechar}>
      <div className="segmentos" role="group" aria-label="Tipo de categoria">
        {([["saida", "Saídas"], ["entrada", "Entradas"]] as const).map(([v, r]) => (
          <button key={v} type="button" aria-pressed={tipo === v} onClick={() => setTipo(v)}><Rotulo acao={r} /></button>
        ))}
      </div>
      <ul ref={deslizar}>
        {ativas.map((c, i) => (
          <li key={c.id} className="previsto">
            {item(c)}
            <button type="button" className="botao-icone" disabled={ocupado || i === 0} aria-label={`Subir ${c.nome}`} onClick={() => mover(c, -1)}><ArrowUp size={16} /></button>
            <button type="button" className="botao-icone" disabled={ocupado || i === ativas.length - 1} aria-label={`Descer ${c.nome}`} onClick={() => mover(c, 1)}><ArrowDown size={16} /></button>
          </li>
        ))}
      </ul>
      {arquivadas.length > 0 && (
        <details className="arquivadas"><summary><Rotulo acao="Arquivadas" /> ({arquivadas.length})</summary>
          <ul>{arquivadas.map((c) => <li key={c.id}>{item(c)}</li>)}</ul>
        </details>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="button" className="botao" onClick={() => setForm({ editando: null })}><Rotulo acao="Nova categoria" /></button>
    </Janela>
  );
}

interface PropsForm {
  tipo: Categoria["tipo"];
  editando: Categoria | null;
  aoConcluir: () => Promise<void>;
  aoVoltar: () => void;
  aoFechar: () => void;
}

function FormCategoria({ tipo, editando, aoConcluir, aoVoltar, aoFechar }: PropsForm) {
  const [nome, setNome] = useState(editando?.nome ?? "");
  const [limite, setLimite] = useState(editando?.limite ? centavosParaCampo(editando.limite) : "");
  const [cor, setCor] = useState<Cor>(editando?.cor ?? "#0064af");
  const [icone, setIcone] = useState<NomeIcone>(editando?.icone ?? "etiqueta");
  const { erro, setErro, ocupado, executar } = useAcao();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    const teto = limite.trim() ? lerValor(limite) : null;
    if (limite.trim() && teto === null) return setErro("Informe um limite, como 500,00, ou deixe em branco");
    const r = esquemaCategoria.safeParse({ nome, tipo, cor, icone, limite: teto });
    if (!r.success) return setErro(r.error.issues[0]?.message ?? "Confira os dados");
    void executar(async () => {
      await (editando ? api.editarCategoria(editando.id, r.data) : api.criarCategoria(r.data));
      await aoConcluir();
    });
  }

  const rotulo = editando?.arquivada ? "Reativar categoria" : "Arquivar categoria";
  return (
    <Janela titulo={editando ? "Editar categoria" : tipo === "saida" ? "Nova categoria de saída" : "Nova categoria de entrada"} aoEnviar={enviar} aoFechar={aoFechar}>
      <label className="campo">
        <span>Nome</span>
        <input data-foco autoComplete="off" maxLength={30} value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      {tipo === "saida" && (
        <label className="campo">
          <span>Limite por mês em R$ (opcional)</span>
          <input inputMode="decimal" autoComplete="off" placeholder="Sem limite" value={limite} onChange={(e) => setLimite(e.target.value)} />
        </label>
      )}
      <fieldset className="campo">
        <legend>Cor</legend>
        <div className="escolhas">
          {(Object.entries(CORES) as [Cor, string][]).map(([v, r]) => (
            <label key={v} className="escolha" title={r}>
              <input type="radio" name="cor" aria-label={r} checked={cor === v} onChange={() => setCor(v)} />
              <span className="icone" style={pintar(v)} />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="campo">
        <legend>Ícone</legend>
        <div className="escolhas">
          {(Object.entries(ICONES) as [NomeIcone, string][]).map(([v, r]) => (
            <label key={v} className="escolha" title={r}>
              <input type="radio" name="icone" aria-label={r} checked={icone === v} onChange={() => setIcone(v)} />
              <Icone categoria={{ cor, icone: v }} />
            </label>
          ))}
        </div>
      </fieldset>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="form-acoes">
        {editando && (
          <button type="button" className="botao-icone" disabled={ocupado} aria-label={rotulo} title={rotulo}
            onClick={() => void executar(async () => {
              await (editando.arquivada ? api.reativarCategoria(editando.id) : api.arquivarCategoria(editando.id));
              await aoConcluir();
            })}>{editando.arquivada ? <ArchiveRestore size={18} /> : <Archive size={18} />}</button>
        )}
        <button type="button" className="botao contorno" onClick={aoVoltar}><Rotulo acao="Voltar" /></button>
        <button type="submit" className="botao" disabled={ocupado}><Rotulo acao="Salvar" /></button>
      </div>
    </Janela>
  );
}
