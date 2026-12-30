// Cores e ícones que uma categoria pode ter.
export const CORES = {
  "#77b502": "Verde", "#1f9e9a": "Verde-água", "#0064af": "Azul", "#4aa3df": "Azul-claro", "#7b3fe4": "Roxo", "#d6478f": "Rosa",
  "#f54526": "Vermelho", "#fd8552": "Laranja", "#edbe03": "Amarelo", "#8b5e3c": "Marrom", "#8d8d92": "Cinza",
} as const;
/** Tom vivo mostrado na tela e cor do desenho sobre ele. O valor gravado no banco continua sendo a chave de CORES. */
export const TONS: Record<Cor, { fundo: string; tinta: string }> = {
  "#77b502": { fundo: "#5fd000", tinta: "#0f2400" }, "#1f9e9a": { fundo: "#00cdb8", tinta: "#00302b" }, "#0064af": { fundo: "#0b66ff", tinta: "#fff" },
  "#4aa3df": { fundo: "#2ab8ff", tinta: "#00283d" }, "#7b3fe4": { fundo: "#7a2dff", tinta: "#fff" }, "#d6478f": { fundo: "#ff2f9a", tinta: "#33001b" },
  "#f54526": { fundo: "#ff2b2b", tinta: "#2e0000" }, "#fd8552": { fundo: "#ff7a14", tinta: "#331500" }, "#edbe03": { fundo: "#ffca00", tinta: "#332800" },
  "#8b5e3c": { fundo: "#a9561a", tinta: "#fff" }, "#8d8d92": { fundo: "#6f7282", tinta: "#fff" },
};
export const ICONES = {
  etiqueta: "Etiqueta", mercado: "Carrinho", alimentacao: "Talheres", carro: "Carro", onibus: "Ônibus", casa: "Casa", conta: "Conta", saude: "Saúde",
  lazer: "Lazer", estudos: "Estudos", trabalho: "Trabalho", moedas: "Moedas", cofrinho: "Cofrinho", presente: "Presente", pet: "Pet",
  viagem: "Viagem", roupa: "Roupa", crianca: "Criança", academia: "Academia", celular: "Celular", ferramenta: "Ferramenta",
} as const;
export type Cor = keyof typeof CORES;
export type NomeIcone = keyof typeof ICONES;
