import { useState } from 'react';
import { VERTENTES, type Vertente } from '../lib/vertentes';
import { ChevronDownIcon } from './icons';

/** Chip da vertente: texto com background, antes do título da tune. */
export function VertenteChip({ vertente }: { vertente?: string | null }) {
  if (!vertente) return null;
  return <span className="vertente-chip">{vertente}</span>;
}

/**
 * Opção que abre a lista de vertentes (postar/editar tune): uma por tune,
 * tocar de novo na marcada remove. Opcional.
 */
export function VertentePicker({
  value,
  onChange,
}: {
  value: Vertente | null;
  onChange: (vertente: Vertente | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="vertente-picker">
      <button
        type="button"
        className="vertente-picker-btn"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>Vertente{value ? `: ${value}` : ' (opcional)'}</span>
        <ChevronDownIcon size={16} />
      </button>
      {open && (
        <div className="vertente-options" role="listbox" aria-label="Vertentes do reggae">
          {VERTENTES.map((vertente) => {
            const selected = value === vertente;
            return (
              <button
                key={vertente}
                type="button"
                role="option"
                aria-selected={selected}
                className={`vertente-option${selected ? ' is-selected' : ''}`}
                onClick={() => {
                  onChange(selected ? null : vertente);
                  setOpen(false);
                }}
              >
                {vertente}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Filtro de vertentes abaixo da pesquisa de tune: clicar filtra só aquela,
 * clicar de novo volta a mostrar todas.
 */
export function VertenteFilter({
  value,
  onChange,
}: {
  value: Vertente | null;
  onChange: (vertente: Vertente | null) => void;
}) {
  return (
    <div className="vertente-filter" aria-label="Filtrar por vertente">
      {VERTENTES.map((vertente) => {
        const selected = value === vertente;
        return (
          <button
            key={vertente}
            type="button"
            aria-pressed={selected}
            className={`vertente-filter-chip${selected ? ' is-selected' : ''}`}
            onClick={() => onChange(selected ? null : vertente)}
          >
            {vertente}
          </button>
        );
      })}
    </div>
  );
}
