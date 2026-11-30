import { Suspense } from "react";
import { notFound } from "next/navigation";
import LoginForm from "./login-form";
import { decodeTenantAssignment } from "../../lib/tenant-link";

type LoginPageProps = {
  searchParams: Promise<{ data?: string | string[] }>;
};

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={null}>
      <ValidatedLogin searchParams={searchParams} />
    </Suspense>
  );
}

async function ValidatedLogin({ searchParams }: LoginPageProps) {
  const { data } = await searchParams;
  if (!decodeTenantAssignment(data)) notFound();

  return <LoginForm data={data as string} />;
}
