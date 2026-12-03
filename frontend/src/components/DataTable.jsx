import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Typography,
} from '@mui/material';
import { api, qs } from '../api.js';
import { useNotify } from '../notify.jsx';

const OPERADORES = [
  { value: 'contains', label: 'contiene' },
  { value: 'equals', label: 'es igual a' },
  { value: 'startsWith', label: 'empieza con' },
  { value: 'endsWith', label: 'termina con' },
  { value: 'gt', label: 'mayor que', soloNumFecha: true },
  { value: 'lt', label: 'menor que', soloNumFecha: true },
];

/**
 * Lista con filtro por columna/operador/valor, orden por columnas y paginación (RF-20).
 * Todo se resuelve en el servidor: la tabla solo manda los parámetros.
 *
 * columns: [{ key, label, type?: 'text'|'number'|'date', render?(row), filterable?: boolean, sortable?: boolean, width? }]
 * actions: (row) => ReactNode   (columna "acción")
 * refreshKey: cambiar su valor fuerza una recarga
 * onQuery: recibe los parámetros vigentes (sin paginación) para exportar con el mismo filtro
 */
export default function DataTable({ endpoint, columns, actions, refreshKey, onQuery, defaultSort, vacio = 'Sin registros' }) {
  const notify = useNotify();
  const filtrables = columns.filter((c) => c.filterable !== false);

  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(5);
  const [sort, setSort] = useState(defaultSort?.key || '');
  const [order, setOrder] = useState(defaultSort?.order || 'asc');
  const [filtroCol, setFiltroCol] = useState(filtrables[0]?.key || '');
  const [operador, setOperador] = useState('contains');
  const [valor, setValor] = useState('');
  const [valorAplicado, setValorAplicado] = useState('');
  const [data, setData] = useState({ rows: [], total: 0 });
  const [cargando, setCargando] = useState(false);
  const peticion = useRef(0);

  // El valor se aplica con una pausa breve para no consultar en cada tecla
  useEffect(() => {
    const t = setTimeout(() => {
      setValorAplicado(valor);
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [valor]);

  const colDef = columns.find((c) => c.key === filtroCol);
  const esTexto = !colDef?.type || colDef.type === 'text';
  const operadores = OPERADORES.filter((o) => !(o.soloNumFecha && esTexto));

  const cargar = useCallback(async () => {
    const id = ++peticion.current;
    const filtro = { column: valorAplicado ? filtroCol : '', operator: operador, value: valorAplicado };
    const consulta = { sort, order: sort ? order : '', ...filtro };
    onQuery?.(consulta);
    setCargando(true);
    try {
      const res = await api.get(`${endpoint}${qs({ page, pageSize, ...consulta })}`);
      if (id === peticion.current) setData(res);
    } catch (e) {
      if (id === peticion.current) notify(e.message, 'error');
    } finally {
      if (id === peticion.current) setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, page, pageSize, sort, order, filtroCol, operador, valorAplicado, refreshKey]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const ordenar = (key) => {
    if (sort === key) setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(key);
      setOrder('asc');
    }
    setPage(0);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end', mb: 2, flexWrap: 'wrap' }}>
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel>Columna</InputLabel>
          <Select
            label="Columna"
            value={filtroCol}
            onChange={(e) => {
              const key = e.target.value;
              const def = columns.find((c) => c.key === key);
              setFiltroCol(key);
              if (def?.type !== 'number' && def?.type !== 'date' && (operador === 'gt' || operador === 'lt')) setOperador('contains');
              setPage(0);
            }}
          >
            {filtrables.map((c) => (
              <MenuItem key={c.key} value={c.key}>{c.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel>Operador</InputLabel>
          <Select label="Operador" value={operador} onChange={(e) => { setOperador(e.target.value); setPage(0); }}>
            {operadores.map((o) => (
              <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <TextField
          size="small"
          label="Valor"
          placeholder="Filtrar valor"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          type={!esTexto && colDef?.type === 'date' ? 'date' : 'text'}
          InputLabelProps={{ shrink: true }}
          sx={{ minWidth: 220 }}
        />
      </Box>

      <TableContainer component={Paper} variant="outlined" sx={{ position: 'relative' }}>
        <Table size="medium">
          <TableHead>
            <TableRow>
              {columns.map((c) => (
                <TableCell key={c.key} sx={{ fontWeight: 700, width: c.width }}>
                  {c.sortable === false ? (
                    c.label
                  ) : (
                    <TableSortLabel active={sort === c.key} direction={sort === c.key ? order : 'asc'} onClick={() => ordenar(c.key)}>
                      {c.label}
                    </TableSortLabel>
                  )}
                </TableCell>
              ))}
              {actions && <TableCell sx={{ fontWeight: 700 }}>acción</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {data.rows.map((row, i) => (
              <TableRow key={row.id ?? row.numero ?? i} hover>
                {columns.map((c) => (
                  <TableCell key={c.key}>{c.render ? c.render(row) : row[c.key]}</TableCell>
                ))}
                {actions && <TableCell sx={{ whiteSpace: 'nowrap' }}>{actions(row)}</TableCell>}
              </TableRow>
            ))}
            {!data.rows.length && !cargando && (
              <TableRow>
                <TableCell colSpan={columns.length + (actions ? 1 : 0)} align="center" sx={{ py: 5 }}>
                  <Typography color="text.secondary">{vacio}</Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {cargando && (
          <Box sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(255,255,255,.6)', display: 'grid', placeItems: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        )}
      </TableContainer>

      <TablePagination
        component="div"
        count={data.total}
        page={page}
        onPageChange={(_, p) => setPage(p)}
        rowsPerPage={pageSize}
        onRowsPerPageChange={(e) => {
          setPageSize(Number(e.target.value));
          setPage(0);
        }}
        rowsPerPageOptions={[5, 10, 25, 50]}
        labelRowsPerPage="Filas por página:"
        labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`}
      />
    </Box>
  );
}
