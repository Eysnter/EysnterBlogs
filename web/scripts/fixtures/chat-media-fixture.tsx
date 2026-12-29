import React from "react";
import {createRoot} from "react-dom/client";
import {ChatApp} from "../../src/components/chat/ChatApp";
createRoot(document.getElementById("app")!).render(<ChatApp apiBase="/api/chat" wsUrl="ws://127.0.0.1:13593/public/chat/ws"/>)
