"use client";

import { useState } from "react";
import {
  ArrowRightIcon,
  CircleAlertIcon,
  EyeIcon,
  EyeOffIcon,
  LockKeyholeIcon,
  UserRoundIcon,
} from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const ERROR_ID = "login-error";

function messageFor(status: number): string {
  if (status === 401) return "Username atau password salah.";
  if (status === 429) return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  if (status === 400) return "Username dan password wajib diisi.";
  return "Server sedang bermasalah. Silakan coba lagi.";
}

export default function LoginForm() {
  const [values, setValues] = useState({ username: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [e.target.name]: e.target.value }));
    if (error) setError("");
  };

  // Validasi kosong ditangani browser lewat `required` (form tanpa noValidate).
  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      if (res.ok) {
        window.location.href = "/dashboard";
        return; // biarkan status "Memproses…" sampai halaman berganti
      }
      setError(messageFor(res.status));
    } catch {
      setError("Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.");
    }
    setPending(false);
  };

  const invalid = error ? true : undefined;
  const describedBy = error ? ERROR_ID : undefined;
  const toggleLabel = showPassword ? "Sembunyikan password" : "Tampilkan password";

  return (
    <form onSubmit={handleSubmit}>
      <FieldGroup className="gap-5">
        {error && (
          <Alert variant="destructive" id={ERROR_ID} className="border-destructive/30 bg-danger-muted">
            <CircleAlertIcon aria-hidden />
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        )}

        <Field>
          <FieldLabel htmlFor="username">Username</FieldLabel>
          <InputGroup className="h-10 bg-card">
            <InputGroupAddon>
              <UserRoundIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id="username"
              name="username"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              autoFocus
              placeholder="Masukkan username"
              value={values.username}
              onChange={handleChange}
              disabled={pending}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          </InputGroup>
        </Field>

        <Field>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <InputGroup className="h-10 bg-card">
            <InputGroupAddon>
              <LockKeyholeIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              enterKeyHint="done"
              placeholder="Masukkan password"
              value={values.password}
              onChange={handleChange}
              disabled={pending}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
            <InputGroupAddon align="inline-end">
              <Tooltip>
                <TooltipTrigger asChild>
                  {/* Nama tetap; status dibawa aria-pressed (tanpa label ganda). */}
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Tampilkan password"
                    aria-pressed={showPassword}
                    aria-controls="password"
                    onClick={() => setShowPassword((s) => !s)}
                    disabled={pending}
                  >
                    {showPassword ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                  </InputGroupButton>
                </TooltipTrigger>
                <TooltipContent>{toggleLabel}</TooltipContent>
              </Tooltip>
            </InputGroupAddon>
          </InputGroup>
        </Field>

        <Button type="submit" size="lg" className="mt-1 h-10 w-full" disabled={pending}>
          {pending ? (
            <>
              <Spinner aria-hidden />
              Memproses…
            </>
          ) : (
            <>
              Masuk
              <ArrowRightIcon aria-hidden data-icon="inline-end" />
            </>
          )}
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          Lupa password? Hubungi administrator sistem.
        </p>
      </FieldGroup>
    </form>
  );
}
