import { redirect } from "next/navigation";

export default function HomePage() {
    // The moment someone hits localhost:3000, bounce them to the login page
    redirect('/login');
}