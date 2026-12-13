import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { Btn, Card, PageTitle } from './ui';

/** A QR code that opens the clock-in page. Print it and put it up in the office. */
export function QrPage() {
  const url = `${window.location.origin}/`;
  const [svg, setSvg] = useState('');
  const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname);

  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#ffffff' } }).then(setSvg);
  }, [url]);

  return (
    <>
      <div className="print:hidden">
        <PageTitle
          title="QR code"
          subtitle="Staff scan this with their phone camera to open the clock-in page. Print it and put it up near the entrance."
          actions={
            <Btn variant="primary" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden="true" />
              Print
            </Btn>
          }
        />
      </div>

      {isLocal && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 print:hidden">
          <strong>Don't print this one yet.</strong> The system is running on this computer only, so the code points to “{url}”, which phones can't open. Once the
          bank's IT team puts the system on its proper web address, open this page from that address and print the code then.
        </p>
      )}

      <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-8 py-8 print:border-0">
        <h2 className="text-center text-2xl font-bold">Clock in here</h2>
        <p className="text-center text-stone-600">Scan with your phone camera, then log in with your Staff ID and PIN.</p>
        <div className="w-full max-w-[300px]" role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="text-center text-sm break-all text-stone-700">{url}</p>
      </Card>
    </>
  );
}
