import { Artifact } from '../types';
import VegaLiteChart from './VegaLiteChart';
import { formatDate, formatNumber } from '../lib/format';

type ArtifactPaneProps = {
  summary?: string;
  artifacts: Artifact[];
  executedSql?: string;
};

export default function ArtifactPane({ summary, artifacts, executedSql }: ArtifactPaneProps) {
  if (!summary && !artifacts?.length && !executedSql) {
    return (
      <div className="flex h-full items-center justify-center rounded-md border border-slate-800 bg-slate-900/40 p-6 text-sm text-slate-400">
        Ask a question to see data visualizations here.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {executedSql && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">Executed SQL</div>
          <pre className="max-h-48 overflow-auto rounded-md border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-200">
            <code>{executedSql.trim()}</code>
          </pre>
        </div>
      )}
      {summary && <p className="text-sm leading-relaxed text-slate-200">{summary}</p>}
      {artifacts?.length === 0 && (
        <div className="text-xs text-slate-500">No artifacts returned for this response.</div>
      )}
      {artifacts.map((artifact, index) => {
        if (artifact.kind === 'chart') {
          return (
            <figure key={`chart-${index}`} className="space-y-2">
              {artifact.meta?.title && (
                <figcaption className="text-sm font-medium text-slate-200">
                  {artifact.meta.title}
                  {artifact.meta?.notes && (
                    <span className="block text-xs font-normal text-slate-400">{artifact.meta.notes}</span>
                  )}
                </figcaption>
              )}
              <VegaLiteChart spec={artifact.spec} />
            </figure>
          );
        }

        if (artifact.kind === 'table') {
          return (
            <div key={`table-${index}`} className="space-y-2">
              {artifact.meta?.title && (
                <div className="text-sm font-medium text-slate-200">
                  {artifact.meta.title}
                  {artifact.meta?.notes && (
                    <span className="block text-xs font-normal text-slate-400">{artifact.meta.notes}</span>
                  )}
                </div>
              )}
              <div className="max-h-72 overflow-auto rounded-md border border-slate-700">
                <table className="min-w-full divide-y divide-slate-800 text-left text-xs text-slate-200">
                  <thead className="bg-slate-900/80">
                    <tr>
                      {artifact.columns.map((column) => (
                        <th key={column} className="px-3 py-2 font-semibold uppercase tracking-wide text-slate-400">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {artifact.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className={rowIndex % 2 === 0 ? 'bg-slate-900/40' : ''}>
                        {row.map((value, columnIndex) => (
                          <td key={`${rowIndex}-${columnIndex}`} className="px-3 py-2 align-top text-slate-100">
                            {renderCell(value)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

function renderCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'number') {
    return formatNumber(value);
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return formatDate(value);
  }
  return String(value);
}
