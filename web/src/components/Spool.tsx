interface Props {
  hex: string | null;
  tags?: string[];
  className?: string;
}

/** Кольорова «котушка» — головний візуальний елемент картки */
export default function Spool({ hex, tags = [], className = 'size-20' }: Props) {
  return (
    <span
      className={`spool block shrink-0 ${className}`}
      style={{ ['--c' as string]: hex ?? '#a1a1aa' }}
      data-rainbow={tags.includes('Rainbow') || undefined}
      data-silk={(tags.includes('Silk') || tags.includes('Metal')) || undefined}
      data-unknown={!hex && !tags.includes('Rainbow') ? true : undefined}
      aria-hidden="true"
    />
  );
}
