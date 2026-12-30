import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";

export type Banco = Database.Database;

// Cada item é uma versão do banco. Nunca edite uma versão já publicada: acrescente outra.
const MIGRACOES: ((db: Banco) => void)[] = [
  (db) => {
    // excluido_em guarda a exclusão sem apagar: permite desfazer e, no futuro, sincronizar.
    db.exec(`
      CREATE TABLE contas (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        saldo_inicial INTEGER NOT NULL DEFAULT 0,
        criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, excluido_em TEXT
      ) STRICT;
      CREATE TABLE categorias (
        id TEXT PRIMARY KEY,
        nome TEXT NOT NULL,
        tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida')),
        cor TEXT NOT NULL,
        ordem INTEGER NOT NULL DEFAULT 0,
        criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, excluido_em TEXT
      ) STRICT;
      CREATE TABLE lancamentos (
        id TEXT PRIMARY KEY,
        tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida','transferencia')),
        valor INTEGER NOT NULL CHECK (valor > 0),
        descricao TEXT NOT NULL DEFAULT '',
        categoria_id TEXT REFERENCES categorias(id),
        conta_id TEXT NOT NULL REFERENCES contas(id),
        conta_destino_id TEXT REFERENCES contas(id),
        data TEXT NOT NULL,
        criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, excluido_em TEXT,
        CHECK ((tipo = 'transferencia') = (conta_destino_id IS NOT NULL)),
        CHECK ((tipo = 'transferencia') = (categoria_id IS NULL))
      ) STRICT;
      CREATE INDEX lancamentos_data ON lancamentos(data) WHERE excluido_em IS NULL;
    `);
    const agora = new Date().toISOString();
    db.prepare("INSERT INTO contas (id, nome, criado_em, atualizado_em) VALUES (?, 'Conta principal', ?, ?)")
      .run(randomUUID(), agora, agora);
    const inserir = db.prepare(
      "INSERT INTO categorias (id, nome, tipo, cor, ordem, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const iniciais: [string, string, string][] = [
      ["Mercado", "saida", "#77b502"],
      ["Alimentação", "saida", "#fd8552"],
      ["Transporte", "saida", "#0064af"],
      ["Moradia", "saida", "#7b3fe4"],
      ["Contas da casa", "saida", "#edbe03"],
      ["Saúde", "saida", "#f54526"],
      ["Lazer", "saida", "#d6478f"],
      ["Estudos", "saida", "#1f9e9a"],
      ["Outros gastos", "saida", "#8d8d92"],
      ["Salário", "entrada", "#77b502"],
      ["Renda extra", "entrada", "#0064af"],
      ["Outras entradas", "entrada", "#8d8d92"],
    ];
    iniciais.forEach(([nome, tipo, cor], i) => inserir.run(randomUUID(), nome, tipo, cor, i, agora, agora));
  },
  // Conta arquivada sai dos formulários, mas o histórico e o saldo dela continuam valendo.
  (db) => { db.exec("ALTER TABLE contas ADD COLUMN arquivado_em TEXT"); },
  // O cartão é uma conta cujo saldo é a dívida. fatura = mês de fechamento, gravado na compra e no pagamento.
  (db) => {
    db.exec(`
      ALTER TABLE contas ADD COLUMN tipo TEXT NOT NULL DEFAULT 'conta' CHECK (tipo IN ('conta','cartao'));
      ALTER TABLE contas ADD COLUMN limite INTEGER;
      ALTER TABLE contas ADD COLUMN fechamento INTEGER;
      ALTER TABLE contas ADD COLUMN vencimento INTEGER;
      ALTER TABLE lancamentos ADD COLUMN fatura TEXT;
    `);
  },
  // Cada parcela é um lançamento próprio, ligado aos outros por compra_id.
  (db) => {
    db.exec(`
      ALTER TABLE lancamentos ADD COLUMN compra_id TEXT;
      ALTER TABLE lancamentos ADD COLUMN parcela INTEGER;
      ALTER TABLE lancamentos ADD COLUMN parcelas INTEGER;
      CREATE INDEX lancamentos_compra ON lancamentos(compra_id) WHERE compra_id IS NOT NULL;
    `);
  },
  // Repetições. O índice único garante um só lançamento por data prevista.
  (db) => {
    db.exec(`
      CREATE TABLE recorrencias (
        id TEXT PRIMARY KEY,
        tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida','transferencia')),
        valor INTEGER NOT NULL CHECK (valor > 0),
        descricao TEXT NOT NULL DEFAULT '',
        categoria_id TEXT REFERENCES categorias(id),
        conta_id TEXT NOT NULL REFERENCES contas(id),
        conta_destino_id TEXT REFERENCES contas(id),
        inicio TEXT NOT NULL,
        frequencia TEXT NOT NULL CHECK (frequencia IN ('semanal','mensal','anual')),
        fim TEXT,
        pausada_desde TEXT,
        criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, excluido_em TEXT
      ) STRICT;
      CREATE TABLE recorrencias_puladas (
        recorrencia_id TEXT NOT NULL REFERENCES recorrencias(id),
        data TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        PRIMARY KEY (recorrencia_id, data)
      ) STRICT;
      ALTER TABLE lancamentos ADD COLUMN recorrencia_id TEXT REFERENCES recorrencias(id);
      ALTER TABLE lancamentos ADD COLUMN prevista TEXT;
      CREATE UNIQUE INDEX lancamentos_prevista ON lancamentos(recorrencia_id, prevista)
        WHERE recorrencia_id IS NOT NULL AND excluido_em IS NULL;
    `);
  },
  // Categoria arquivada sai dos formulários, mas continua aparecendo nos lançamentos antigos.
  (db) => {
    db.exec(`
      ALTER TABLE categorias ADD COLUMN arquivado_em TEXT;
      ALTER TABLE categorias ADD COLUMN icone TEXT NOT NULL DEFAULT 'etiqueta';
    `);
    const usar = db.prepare("UPDATE categorias SET icone = ? WHERE nome = ?");
    for (const [nome, icone] of [
      ["Mercado", "mercado"], ["Alimentação", "alimentacao"], ["Transporte", "carro"], ["Moradia", "casa"], ["Contas da casa", "conta"],
      ["Saúde", "saude"], ["Lazer", "lazer"], ["Estudos", "estudos"], ["Salário", "trabalho"], ["Renda extra", "moedas"],
    ]) usar.run(icone, nome);
  },
  // Limite mensal da categoria, e de qual linha do extrato veio cada lançamento importado.
  (db) => {
    db.exec(`
      ALTER TABLE categorias ADD COLUMN limite INTEGER;
      ALTER TABLE lancamentos ADD COLUMN chave_importacao TEXT;
      ALTER TABLE lancamentos ADD COLUMN lote_importacao TEXT;
      CREATE INDEX lancamentos_importacao ON lancamentos(lote_importacao) WHERE lote_importacao IS NOT NULL;
    `);
  },
];

/** `versao` só é usada nos testes, para criar um banco antigo. */
export function abrirBanco(caminho: string, versao = MIGRACOES.length): Banco {
  if (caminho !== ":memory:") mkdirSync(dirname(caminho), { recursive: true });
  const db = new Database(caminho);
  try {
    preparar(db, versao);
  } catch (e) {
    db.close();
    throw e;
  }
  return db;
}

function preparar(db: Banco, versao: number) {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const atual = db.pragma("user_version", { simple: true }) as number;
  if (atual > MIGRACOES.length) throw new Error("Este banco foi criado por uma versão mais nova do SimpleFi. Atualize o app.");
  MIGRACOES.slice(atual, versao).forEach((migrar, i) => {
    db.transaction(() => {
      migrar(db);
      db.pragma(`user_version = ${atual + i + 1}`);
    })();
  });
}
