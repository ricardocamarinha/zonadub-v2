/**
 * Barrinha de progresso de upload (embaixo do formulário): progresso real
 * do envio, degradê reggae, some quando conclui (quem chama limpa o estado).
 */
export function UploadProgress({
  label,
  percent,
}: {
  label: string;
  percent: number;
}) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="upload-progress" role="status" aria-live="polite">
      <span className="upload-progress-label">
        {label} {value}%
      </span>
      <div
        className="upload-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
      >
        <div
          className="upload-progress-fill"
          style={{ transform: `scaleX(${value / 100})` }}
        />
      </div>
    </div>
  );
}
