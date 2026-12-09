"use client";

import { QRCodeSVG } from "qrcode.react";

import { MfaForm } from "./mfa-form";

type Props = {
  secret: string;
  otpauthUrl: string;
  onVerified: () => void;
  onExpired: (message: string) => void;
};

// First-time enrolment. The QR is drawn locally from otpauth_url: nothing goes to a third party.
export function TotpSetup({ secret, otpauthUrl, onVerified, onExpired }: Props): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Pindai kode QR dengan aplikasi autentikator (Google Authenticator, Authy, dll.), lalu masukkan kode yang
        muncul.
      </p>
      <div className="self-center rounded-md bg-white p-3">
        <QRCodeSVG value={otpauthUrl} size={176} title="Kode QR autentikator" />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Atau masukkan kunci ini secara manual:</span>
        <code className="break-all rounded-md bg-muted px-2 py-1 font-mono text-sm">{secret}</code>
      </div>
      <MfaForm onVerified={onVerified} onExpired={onExpired} />
    </div>
  );
}
