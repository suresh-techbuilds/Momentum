import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrandMark } from '@/components/BrandMark';
import { ProgressRing } from '@/components/ProgressRing';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBoundary } from '@/components/ErrorBoundary';

describe('core UI components', () => {
  it('renders BrandMark SVG with accessible branding', () => {
    const { container } = render(<BrandMark size={36} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('width', '36');
  });

  it('renders ProgressRing with clamped percentage readout', () => {
    render(<ProgressRing value={72.5} centerLabel="Annual" />);
    expect(screen.getByText('73%')).toBeInTheDocument();
    expect(screen.getByText('Annual')).toBeInTheDocument();
  });

  it('renders EmptyState title and description', () => {
    render(<EmptyState icon={<span aria-hidden="true">✓</span>} title="No tasks due" description="Enjoy your deep work window." />);
    expect(screen.getByText('No tasks due')).toBeInTheDocument();
    expect(screen.getByText('Enjoy your deep work window.')).toBeInTheDocument();
  });

  it('catches runtime render errors cleanly inside ErrorBoundary', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Bomb(): never {
      throw new Error('Synthetic render failure');
    }
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(screen.getByText(/Synthetic render failure/i)).toBeInTheDocument();
    spy.mockRestore();
  });
});
