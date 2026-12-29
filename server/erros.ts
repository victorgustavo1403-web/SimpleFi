/** Erro com mensagem feita para aparecer na tela. */
export class ErroDeUso extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}
