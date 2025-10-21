import { useEffect, useRef, useState } from 'react';
import embed, { VisualizationSpec } from 'vega-embed';

const REQUIRED_SCHEMA = 'https://vega.github.io/schema/vega-lite/v5.json';

type VegaLiteChartProps = {
  spec: Record<string, any>;
};

export default function VegaLiteChart({ spec }: VegaLiteChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let view: { finalize: () => void } | null = null;

    async function render() {
      if (!containerRef.current) {
        return;
      }

      if (!spec?.data?.values) {
        setError('Chart spec must include inline data.values.');
        return;
      }

      const validatedSpec: VisualizationSpec = {
        $schema: spec.$schema ?? REQUIRED_SCHEMA,
        ...spec,
        data: {
          ...(spec.data ?? {}),
          values: spec.data.values
        }
      };

      try {
        const result = await embed(containerRef.current, validatedSpec, {
          actions: false,
          renderer: 'canvas'
        });
        view = result.view;
        if (!isCancelled) {
          setError(null);
        }
      } catch (renderError) {
        if (!isCancelled) {
          setError(renderError instanceof Error ? renderError.message : 'Unable to render chart');
        }
      }
    }

    render();

    return () => {
      isCancelled = true;
      if (view) {
        view.finalize();
      }
    };
  }, [spec]);

  if (error) {
    return <div className="rounded-md border border-rose-700 bg-rose-900/20 p-3 text-sm text-rose-200">{error}</div>;
  }

  return <div ref={containerRef} className="w-full" />;
}
