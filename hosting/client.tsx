import { hydrateRoot } from "react-dom/client";
import { Page, type PageData } from "./page";
import "../src/app/globals.css";
import "./fonts.css";

const data: PageData = JSON.parse(document.getElementById("initial-page")!.textContent!);
hydrateRoot(document.getElementById("app")!, <Page data={data} />);
