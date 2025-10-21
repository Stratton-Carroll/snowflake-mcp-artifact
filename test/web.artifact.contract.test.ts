import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ArtifactPane from '../web/src/components/ArtifactPane';

vi.mock('vega-embed', () => ({
  __esModule: true,
  default: vi.fn(async () => ({ view: { finalize: vi.fn() } }))
}));

describe('Artifact rendering contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders summary and chart metadata when provided', async () => {
    const artifacts = [
      {
        kind: 'chart' as const,
        library: 'vega-lite' as const,
        spec: {
          data: { values: [{ date: '2024-01-01', metric: 42 }] },
          mark: { type: 'line' }
        },
        meta: { title: 'Daily Revenue', notes: 'Stub data' }
      }
    ];

    render(<ArtifactPane summary="Summary text" artifacts={artifacts} />);

    expect(screen.getByText('Summary text')).toBeTruthy();
    expect(screen.getByText('Daily Revenue')).toBeTruthy();
  });

  it('shows placeholder when there are no artifacts yet', () => {
    render(<ArtifactPane summary={undefined} artifacts={[]} />);
    expect(screen.getByText(/ask a question/i)).toBeTruthy();
  });
});
