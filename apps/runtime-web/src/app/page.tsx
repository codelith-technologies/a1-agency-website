import { redirect } from "next/navigation";

export default function RuntimeHomePage(): never {
  redirect("/jobs");
}
