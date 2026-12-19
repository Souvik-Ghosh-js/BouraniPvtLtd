'use client';

import JsBarcode from 'jsbarcode';
import { useEffect, useRef } from 'react';

export default function Barcode({ value, height = 40, width = 1.4, fontSize = 11, displayValue = true, className }: { value: string; height?: number; width?: number; fontSize?: number; displayValue?: boolean; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, value, { format: 'CODE128', height, width, fontSize, displayValue, margin: 0, font: 'monospace' });
    } catch {
      /* invalid value */
    }
  }, [value, height, width, fontSize, displayValue]);
  return <svg ref={ref} className={className} />;
}
