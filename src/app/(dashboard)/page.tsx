import { redirect } from "next/navigation";

// "/" is where login lands; the real landing area is the overview.
export default function Home(): never {
  redirect("/overview");
}
