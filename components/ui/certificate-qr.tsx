import { buildQrSvgData } from "@/lib/certificates/types";

interface CertificateQrProps {
  url: string;
  sizePx?: number;
  label?: string;
  className?: string;
}

export function CertificateQr({
  url,
  sizePx = 76,
  label = "Scan to verify Gocara certificate",
  className,
}: CertificateQrProps) {
  const qr = buildQrSvgData(url);
  const viewSize = qr.size + 4;

  return (
    <div
      className={className}
      data-testid="certificate-qr"
      data-qr-url={url}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        padding: "4px",
        borderRadius: "6px",
        background: "#ffffff",
        border: "1px solid #d5d1c5",
        boxSizing: "border-box",
        flexShrink: 0,
      }}
    >
      <svg
        role="img"
        aria-label={label}
        data-testid="certificate-qr-svg"
        width="100%"
        height="100%"
        viewBox={`-2 -2 ${viewSize} ${viewSize}`}
        shapeRendering="crispEdges"
        style={{ display: "block" }}
      >
        <rect x={-2} y={-2} width={viewSize} height={viewSize} fill="#ffffff" />
        <path d={qr.path} fill="#111622" />
      </svg>
    </div>
  );
}
