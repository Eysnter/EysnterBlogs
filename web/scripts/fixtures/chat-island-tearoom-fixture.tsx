import React from "react";
import {createRoot} from "react-dom/client";
import {ChatApp} from "../../src/components/chat/ChatApp";
import "../../src/components/chat/chat-island-skin.css";
import "../../src/components/chat/chat-island-tearoom.css";
createRoot(document.getElementById("app")!).render(<ChatApp apiBase="/api/chat" wsUrl="ws://127.0.0.1:13594/public/chat/ws"/>);
