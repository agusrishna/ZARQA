import { DEVICES, VITALS, VITAL_NAMES, p75, vitalText, type VitalTotals } from '@/lib/seller/vitals';
import { Card, CardTitle } from '@/components/seller/SellerUi';

// Real visitors' page speed: what three out of four visits get, per device.
export function SpeedCard({ vitals }: { vitals: VitalTotals }) {
  const rows = VITAL_NAMES.map((name) => ({ name, cells: DEVICES.map((d) => ({ ...d, result: p75(vitals, d.id, name) })) }));
  const empty = rows.every((row) => row.cells.every((cell) => !cell.result));
  return (
    <Card label="Kecepatan toko">
      <CardTitle>Kecepatan toko</CardTitle>
      {empty ? <p className="mt-3 text-sm text-neutral-600">Belum ada kunjungan yang terukur pada periode ini.</p> : (
        <table className="mt-3 w-full text-left text-sm">
          <thead><tr className="text-xs text-neutral-600"><th scope="col" className="pb-2 font-normal">3 dari 4 kunjungan</th>{DEVICES.map((d) => <th key={d.id} scope="col" className="pb-2 pl-2 font-normal">{d.label}</th>)}</tr></thead>
          <tbody>
            {rows.map(({ name, cells }) => (
              <tr key={name} className="border-t border-neutral-100 align-top">
                <th scope="row" className="py-2.5 font-normal text-neutral-900">{VITALS[name].label}<span className="block text-xs text-neutral-600">Target {vitalText(name, VITALS[name].good)}</span></th>
                {cells.map(({ id, result }) => (
                  <td key={id} className="py-2.5 pl-2 text-neutral-900">
                    {result ? <>{vitalText(name, result.limit)}<span className={`block text-xs ${result.good ? 'text-accent' : 'text-red-800'}`}>{result.good ? 'Baik' : 'Perlu dipercepat'} · {result.samples.toLocaleString('id-ID')} sampel</span></> : '–'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
