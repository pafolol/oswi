import { Nav } from "@/sections/Nav";
import { Hero } from "@/sections/Hero";
import { Stats } from "@/sections/Stats";
import { Team } from "@/sections/Team";
import { Work } from "@/sections/Work";
import { Ios } from "@/sections/Ios";
import { How } from "@/sections/How";
import { Faq } from "@/sections/Faq";
import { Closing, Footer } from "@/sections/Closing";

export default function App() {
  return (
    <>
      <Nav />
      <Hero />
      <main>
        <Stats />
        <Team />
        <Work />
        <Ios />
        <How />
        <Faq />
        <Closing />
      </main>
      <Footer />
    </>
  );
}
