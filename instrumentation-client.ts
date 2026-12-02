import { listenForBack } from "@/components/app-shell/dialog-history";

// Runs in the browser before Next.js's router starts (a Next.js file convention). Only this: the dialogs'
// Back listener has to come before the router's (context/architecture.md → Navigation History).
listenForBack();
