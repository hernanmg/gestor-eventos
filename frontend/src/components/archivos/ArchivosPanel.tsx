import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download, ExternalLink, FileArchive, FileImage, FileSpreadsheet, FileText, FileVideo, FolderOpen, Link2, Loader2, Lock, Pencil, Trash2, Upload, X,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Miniatura, useBlobAdjunto } from '@/components/novedades/novedadesUi';
import { prepararArchivo } from '@/hooks/useNovedades';
import {
  descargarArchivo, formatBytes, rutaContenidoArchivo, useArchivos, useCrearEnlace, useDeleteArchivo, useResumenArchivos, useSubirArchivos, useUpdateArchivo,
} from '@/hooks/useArchivos';
import { useAuth } from '@/hooks/useAuth';
import { formatDate } from '@/lib/formatters';
import { cn, getApiErrorMessage } from '@/lib/utils';
import type { AmbitoArchivo, ArchivoRepo } from '@/types';

// Carpeta de archivos de un evento, proveedor, factura, empleado o de la
// empresa (repositorio, pilar 11). La categoría hace de subcarpeta. Se usa
// dentro de cada pantalla (pestaña o sección) y en /archivos.

const inputCls = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring';
const labelCls = 'mb-1 block text-xs font-medium text-muted-foreground';

// Lo personal o societario arranca como confidencial (se puede destildar)
const CONFIDENCIAL_POR_DEFECTO: Record<AmbitoArchivo, boolean> = { EMPRESA: true, EMPLEADO: true, EVENTO: false, PROVEEDOR: false, FACTURA: false };

export function IconoArchivo({ a, size = 18 }: { a: Pick<ArchivoRepo, 'mime' | 'es_enlace' | 'nombre'>; size?: number }) {
  const m = a.mime ?? '';
  const I = a.es_enlace ? Link2
    : m.startsWith('image/') ? FileImage
    : m.startsWith('video/') ? FileVideo
    : /sheet|excel|csv/.test(m) || /\.(xlsx?|csv)$/i.test(a.nombre) ? FileSpreadsheet
    : /zip|rar|7z|compressed/.test(m) ? FileArchive
    : FileText;
  return <I size={size} className="shrink-0 text-muted-foreground" />;
}

export default function ArchivosPanel({ ambito, entidadId, titulo, compacto }: {
  ambito: AmbitoArchivo; entidadId?: number | null; titulo?: string; compacto?: boolean;
}) {
  const { user } = useAuth();
  const puedeCargar = user?.rol === 'ADMIN' || user?.rol === 'OPERADOR';
  const { data: archivos = [], isLoading } = useArchivos({ ambito, entidad_id: ambito === 'EMPRESA' ? null : entidadId ?? null });
  const { data: resumen } = useResumenArchivos();
  const [categoria, setCategoria] = useState<string | null>(null);
  const [subir, setSubir] = useState<'archivo' | 'enlace' | null>(null);
  const [editar, setEditar] = useState<ArchivoRepo | null>(null);
  const [ver, setVer] = useState<ArchivoRepo | null>(null);

  const categorias = useMemo(() => [...new Set(archivos.map(a => a.categoria))].sort((a, b) => a.localeCompare(b)), [archivos]);
  const visibles = categoria ? archivos.filter(a => a.categoria === categoria) : archivos;
  const porCategoria = useMemo(() => {
    const m = new Map<string, ArchivoRepo[]>();
    for (const a of visibles) m.set(a.categoria, [...(m.get(a.categoria) ?? []), a]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visibles]);
  const sugeridas = resumen?.categorias[ambito] ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {titulo && <h3 className="flex items-center gap-1.5 text-base font-semibold"><FolderOpen size={18} /> {titulo}</h3>}
        <span className="text-xs text-muted-foreground">{archivos.length} archivo{archivos.length === 1 ? '' : 's'}</span>
        {puedeCargar && (
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setSubir('enlace')}><Link2 size={14} className="mr-1" /> Enlace</Button>
            <Button size="sm" onClick={() => setSubir('archivo')}><Upload size={14} className="mr-1" /> Subir</Button>
          </div>
        )}
      </div>

      {categorias.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <Chip activo={!categoria} onClick={() => setCategoria(null)}>Todas</Chip>
          {categorias.map(c => (
            <Chip key={c} activo={categoria === c} onClick={() => setCategoria(categoria === c ? null : c)}>
              {c} <span className="text-muted-foreground">{archivos.filter(a => a.categoria === c).length}</span>
            </Chip>
          ))}
        </div>
      )}

      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Cargando archivos…</p>
      ) : archivos.length === 0 ? (
        <p className={cn('rounded-lg border border-dashed border-border px-4 text-center text-sm text-muted-foreground', compacto ? 'py-4' : 'py-8')}>
          Todavía no hay archivos.{puedeCargar && ' Subí contratos, planos, fotos o constancias, o cargá el enlace de un video o una carpeta de Drive.'}
        </p>
      ) : (
        <div className="space-y-3">
          {porCategoria.map(([cat, lista]) => (
            <div key={cat}>
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{cat}</p>
              <ul className="divide-y divide-border rounded-lg border border-border bg-white">
                {lista.map(a => (
                  <FilaArchivo key={a.id} a={a} onVer={() => setVer(a)} onEditar={() => setEditar(a)} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {subir && (
        <SubirDialog
          modo={subir} ambito={ambito} entidadId={entidadId ?? null} sugeridas={sugeridas}
          categoriaInicial={categoria ?? undefined} maxMb={resumen?.max_mb ?? 25} onClose={() => setSubir(null)}
        />
      )}
      {editar && <EditarDialog a={editar} sugeridas={sugeridas} onClose={() => setEditar(null)} />}
      {ver && <VisorArchivo a={ver} onClose={() => setVer(null)} />}
    </div>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" onClick={onClick}
      className={cn('rounded-full border px-2.5 py-0.5 text-xs', activo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-white hover:bg-[var(--bg-secondary)]')}
    >
      {children}
    </button>
  );
}

export function FilaArchivo({ a, onVer, onEditar, conDuenio }: { a: ArchivoRepo; onVer: () => void; onEditar: () => void; conDuenio?: boolean }) {
  const borrar = useDeleteArchivo();
  const esImagen = !a.es_enlace && !!a.mime?.startsWith('image/');
  const abrir = () => (a.es_enlace && a.url ? window.open(a.url, '_blank', 'noopener') : onVer());
  return (
    <li className="flex items-center gap-3 px-3 py-2 text-sm">
      {esImagen
        ? <Miniatura id={a.id} mime={a.mime!} nombre={a.nombre} ruta={rutaContenidoArchivo(a.id)} className="h-10 w-10" onClick={onVer} />
        : <button type="button" onClick={abrir} className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-[var(--bg-secondary)]"><IconoArchivo a={a} /></button>}
      <div className="min-w-0 flex-1">
        <button type="button" onClick={abrir} className="flex max-w-full items-center gap-1.5 text-left font-medium hover:underline">
          <span className="truncate">{a.nombre}</span>
          {a.confidencial && <Lock size={12} className="shrink-0 text-amber-700" aria-label="Confidencial" />}
          {a.es_enlace && <ExternalLink size={12} className="shrink-0 text-muted-foreground" />}
        </button>
        <p className="truncate text-xs text-muted-foreground">
          {conDuenio && a.duenio && <><Link to={a.duenio.ruta} className="underline">{a.duenio.nombre}</Link> · {a.categoria} · </>}
          {a.es_enlace ? 'Enlace' : formatBytes(a.tamanio)} · {formatDate(a.created_at)}{a.subido_por && ` · ${a.subido_por}`}
          {a.descripcion && ` · ${a.descripcion}`}
        </p>
      </div>
      <div className="flex shrink-0 gap-0.5">
        {!a.es_enlace && (
          <button type="button" className="rounded p-1.5 hover:bg-[var(--bg-secondary)]" title="Descargar" onClick={() => descargarArchivo(a)}><Download size={14} /></button>
        )}
        {a.puede_editar && (
          <>
            <button type="button" className="rounded p-1.5 hover:bg-[var(--bg-secondary)]" title="Editar" onClick={onEditar}><Pencil size={14} /></button>
            <button
              type="button" className="rounded p-1.5 text-red-600 hover:bg-[var(--bg-secondary)]" title="Eliminar"
              onClick={() => { if (window.confirm(`¿Eliminar "${a.nombre}"?`)) borrar.mutate(a.id); }}
            ><Trash2 size={14} /></button>
          </>
        )}
      </div>
    </li>
  );
}

function CampoCategoria({ value, onChange, sugeridas }: { value: string; onChange: (v: string) => void; sugeridas: string[] }) {
  return (
    <label className="block">
      <span className={labelCls}>Categoría (la subcarpeta)</span>
      <input className={inputCls} list="categorias-archivo" value={value} onChange={e => onChange(e.target.value)} placeholder="Elegí o escribí una" required />
      <datalist id="categorias-archivo">{sugeridas.map(c => <option key={c} value={c} />)}</datalist>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {sugeridas.map(c => (
          <button key={c} type="button" onClick={() => onChange(c)} className={cn('rounded-full border px-2 py-0.5 text-[11px]', value === c ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-[var(--bg-secondary)]')}>{c}</button>
        ))}
      </div>
    </label>
  );
}

function SubirDialog({ modo, ambito, entidadId, sugeridas, categoriaInicial, maxMb, onClose }: {
  modo: 'archivo' | 'enlace'; ambito: AmbitoArchivo; entidadId: number | null; sugeridas: string[];
  categoriaInicial?: string; maxMb: number; onClose: () => void;
}) {
  const subir = useSubirArchivos();
  const enlace = useCrearEnlace();
  const [categoria, setCategoria] = useState(categoriaInicial ?? '');
  const [descripcion, setDescripcion] = useState('');
  const [confidencial, setConfidencial] = useState(CONFIDENCIAL_POR_DEFECTO[ambito]);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [nombre, setNombre] = useState('');
  const [url, setUrl] = useState('');
  const [progreso, setProgreso] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const agregar = (lista: FileList | null) => {
    if (!lista) return;
    const nuevos = Array.from(lista);
    const grandes = nuevos.filter(f => f.size > maxMb * 1024 * 1024 && !f.type.startsWith('image/'));
    if (grandes.length) setError(`${grandes.map(f => f.name).join(', ')}: pesa más de ${maxMb} MB. Para videos grandes, subilo a Drive y cargá el enlace.`);
    setArchivos(p => [...p, ...nuevos.filter(f => !grandes.includes(f))].slice(0, 10));
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setAviso(null);
    const datos = { ambito, entidad_id: entidadId, categoria: categoria.trim(), descripcion: descripcion.trim() || null, confidencial };
    try {
      if (modo === 'enlace') {
        await enlace.mutateAsync({ ...datos, nombre: nombre.trim(), url: url.trim() });
        onClose();
        return;
      }
      if (!archivos.length) { setError('Elegí al menos un archivo'); return; }
      // Las fotos se achican (1600 px) sólo en la categoría Fotos: un plano escaneado necesita su resolución
      const listos = /^fotos?$/i.test(categoria.trim()) ? await Promise.all(archivos.map(prepararArchivo)) : archivos;
      setProgreso(0);
      const r = await subir.mutateAsync({ ...datos, archivos: listos, onProgreso: setProgreso });
      if (r.repetidos.length) {
        setAviso(`Ya estaban en esta carpeta y no se volvieron a subir: ${r.repetidos.join(', ')}.`);
        setArchivos([]); setProgreso(null);
        return;
      }
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err)); setProgreso(null);
    }
  };
  const ocupado = subir.isPending || enlace.isPending;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{modo === 'enlace' ? 'Agregar un enlace' : 'Subir archivos'}</DialogTitle></DialogHeader>
        <form onSubmit={enviar} className="space-y-3">
          {modo === 'archivo' ? (
            <div>
              <div className="flex flex-wrap gap-1.5">
                {archivos.map((a, i) => (
                  <span key={i} className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
                    <span className="max-w-48 truncate">{a.name}</span> <span className="text-muted-foreground">{formatBytes(a.size)}</span>
                    <button type="button" onClick={() => setArchivos(p => p.filter((_, j) => j !== i))} aria-label="Quitar"><X size={12} /></button>
                  </span>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" className="mt-1.5" onClick={() => fileRef.current?.click()}>
                <Upload size={14} className="mr-1" /> Elegir archivos
              </Button>
              <input ref={fileRef} type="file" multiple className="hidden" onChange={e => { agregar(e.target.files); e.target.value = ''; }} />
              <p className="mt-1 text-[11px] text-muted-foreground">Hasta 10 por vez y {maxMb} MB cada uno. PDF, fotos, planos, Excel, Word, videos cortos.</p>
            </div>
          ) : (
            <>
              <label className="block">
                <span className={labelCls}>Nombre</span>
                <input className={inputCls} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej. Video del armado día 2" required autoFocus />
              </label>
              <label className="block">
                <span className={labelCls}>Enlace</span>
                <input className={inputCls} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://drive.google.com/…" required />
              </label>
            </>
          )}
          <CampoCategoria value={categoria} onChange={setCategoria} sugeridas={sugeridas} />
          <label className="block">
            <span className={labelCls}>Descripción (opcional)</span>
            <input className={inputCls} value={descripcion} onChange={e => setDescripcion(e.target.value)} placeholder="Ej. Versión final aprobada por el cliente" />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />
            <span>Confidencial: sólo lo ven los administradores y quien lo sube</span>
          </label>
          <p className="text-[11px] text-muted-foreground">No subas claves ni fotos de tarjetas con el número completo.</p>
          {progreso !== null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-secondary)]"><div className="h-full bg-primary transition-all" style={{ width: `${progreso}%` }} /></div>
          )}
          {aviso && <p className="rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-900">{aviso}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>{aviso ? 'Cerrar' : 'Cancelar'}</Button>
            <Button type="submit" disabled={ocupado}>{ocupado && <Loader2 size={14} className="mr-1 animate-spin" />} {modo === 'enlace' ? 'Guardar' : 'Subir'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditarDialog({ a, sugeridas, onClose }: { a: ArchivoRepo; sugeridas: string[]; onClose: () => void }) {
  const upd = useUpdateArchivo();
  const [nombre, setNombre] = useState(a.nombre);
  const [categoria, setCategoria] = useState(a.categoria);
  const [descripcion, setDescripcion] = useState(a.descripcion ?? '');
  const [confidencial, setConfidencial] = useState(a.confidencial);
  const [error, setError] = useState<string | null>(null);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await upd.mutateAsync({ id: a.id, nombre: nombre.trim(), categoria: categoria.trim(), descripcion: descripcion.trim() || null, confidencial });
      onClose();
    } catch (err) { setError(getApiErrorMessage(err)); }
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Editar archivo</DialogTitle></DialogHeader>
        <form onSubmit={enviar} className="space-y-3">
          <label className="block"><span className={labelCls}>Nombre</span><input className={inputCls} value={nombre} onChange={e => setNombre(e.target.value)} required /></label>
          <CampoCategoria value={categoria} onChange={setCategoria} sugeridas={sugeridas} />
          <label className="block"><span className={labelCls}>Descripción</span><input className={inputCls} value={descripcion} onChange={e => setDescripcion(e.target.value)} /></label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={confidencial} onChange={e => setConfidencial(e.target.checked)} />
            <span>Confidencial: sólo lo ven los administradores y quien lo subió</span>
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={upd.isPending}>Guardar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function VisorArchivo({ a, onClose }: { a: ArchivoRepo; onClose: () => void }) {
  const m = a.mime ?? '';
  const previsualiza = /^(image\/|application\/pdf|video\/|audio\/|text\/plain)/.test(m) && !/svg/.test(m);
  const { url, isLoading } = useBlobAdjunto(a.id, previsualiza, rutaContenidoArchivo(a.id));
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader><DialogTitle className="truncate pr-6 text-sm">{a.nombre}</DialogTitle></DialogHeader>
        {!previsualiza ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Este tipo de archivo no se puede ver acá: descargalo para abrirlo.</p>
        ) : isLoading || !url ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : m.startsWith('image/') ? (
          <img src={url} alt={a.nombre} className="max-h-[75dvh] w-full rounded-lg object-contain" />
        ) : m.startsWith('video/') ? (
          <video src={url} controls className="max-h-[75dvh] w-full rounded-lg" />
        ) : m.startsWith('audio/') ? (
          <audio src={url} controls className="w-full" />
        ) : (
          <iframe src={url} title={a.nombre} className="h-[75dvh] w-full rounded-lg border" />
        )}
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => descargarArchivo(a)}><Download size={15} className="mr-1.5" /> Descargar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
