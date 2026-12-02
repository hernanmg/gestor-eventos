// multer (busboy) entrega el nombre del archivo subido en latin1: un
// "Plano escenario ñ.pdf" llega como "Plano escenario Ã±.pdf". Se vuelve a
// leer como UTF-8; si eso da caracteres inválidos (el nombre ya venía bien o
// en otra codificación), se deja como llegó.
export function nombreArchivoUtf8(n: string): string;
export function nombreArchivoUtf8(n: string | undefined): string | undefined;
export function nombreArchivoUtf8(n: string | undefined): string | undefined {
  if (n == null) return n;
  const u = Buffer.from(n, 'latin1').toString('utf8');
  return u.includes('�') ? n : u;
}
