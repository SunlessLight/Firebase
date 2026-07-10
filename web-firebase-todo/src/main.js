import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  doc,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import { getAI, getGenerativeModel, GoogleAIBackend } from "firebase/ai";

import { firebaseConfig } from "./firebase.js";
import "./styles.css";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const ai = getAI(app, { backend: new GoogleAIBackend() });
const model = getGenerativeModel(ai, { model: "gemini-2.5-flash" });

const authCard = document.getElementById("authCard");
const appCard = document.getElementById("appCard");

const authForm = document.getElementById("authForm");
const emailEl = document.getElementById("email");
const passwordEl = document.getElementById("password");
const signInBtn = document.getElementById("signInBtn");
const signUpBtn = document.getElementById("signUpBtn");
const authMsg = document.getElementById("authMsg");

const userEmail = document.getElementById("userEmail");
const signOutBtn = document.getElementById("signOutBtn");

const todoForm = document.getElementById("todoForm");
const todoText = document.getElementById("todoText");
const todoList = document.getElementById("todoList");
const todoLoader = document.getElementById("todoLoader");

const summarizeBtn = document.getElementById("summarizeBtn");
const summaryBox = document.getElementById("summaryBox");
const appMsg = document.getElementById("appMsg");

function setMsg(el, text, kind = "") {
  el.textContent = text || "";
  el.classList.remove("error", "ok");
  if (kind) el.classList.add(kind);
}

function requireUser() {
  const u = auth.currentUser;
  if (!u) throw new Error("Not signed in");
  return u;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return c;
    }
  });
}

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  setMsg(authMsg, "");
  setMsg(appMsg, "");
  const email = emailEl.value.trim();
  const password = passwordEl.value;
  signInBtn.disabled = true;
  signUpBtn.disabled = true;
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    setMsg(authMsg, err?.message || "Sign in failed", "error");
  } finally {
    signInBtn.disabled = false;
    signUpBtn.disabled = false;
  }
});

signUpBtn.addEventListener("click", async (e) => {
  e.preventDefault();
  const email = emailEl.value.trim();
  const password = passwordEl.value;
  if (!email || !password) {
    setMsg(authMsg, "Please enter email and password.", "error");
    return;
  }
  if (password.length < 6) {
    setMsg(authMsg, "Password must be at least 6 characters.", "error");
    return;
  }
  setMsg(authMsg, "");
  setMsg(appMsg, "");
  signInBtn.disabled = true;
  signUpBtn.disabled = true;
  try {
    await createUserWithEmailAndPassword(auth, email, password);
    setMsg(authMsg, "Account created. You are signed in.", "ok");
  } catch (err) {
    setMsg(authMsg, err?.message || "Sign up failed", "error");
  } finally {
    signInBtn.disabled = false;
    signUpBtn.disabled = false;
  }
});

signOutBtn.addEventListener("click", async () => {
  await signOut(auth);
});

let unsubscribeTodos = null;
let currentTodos = [];

function startTodosListener(uid) {
  if (unsubscribeTodos) unsubscribeTodos();
  todoList.innerHTML = "";
  currentTodos = [];
  todoLoader.classList.remove("hidden");
  todoList.classList.add("hidden");

  const todosRef = collection(db, "todos");
  const q = query(todosRef, where("uid", "==", uid));

  function hideLoader() {
    todoLoader.classList.add("hidden");
    todoList.classList.remove("hidden");
  }

  unsubscribeTodos = onSnapshot(
    q,
    (snap) => {
      currentTodos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      currentTodos.sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      hideLoader();
      renderTodos(currentTodos);
    },
    (err) => {
      hideLoader();
      setMsg(appMsg, err?.message || "Failed to load todos", "error");
    },
  );
}

function renderTodos(items) {
  todoList.innerHTML = "";
  for (const t of items) {
    const li = document.createElement("li");
    li.className = "item" + (t.done ? " done" : "");

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !!t.done;
    cb.addEventListener("change", async () => {
      setMsg(appMsg, "");
      try {
        await updateDoc(doc(db, "todos", t.id), { done: cb.checked });
      } catch (err) {
        setMsg(appMsg, err?.message || "Update failed", "error");
      }
    });

    const text = document.createElement("div");
    text.className = "text";
    text.innerHTML = escapeHtml(t.text || "");

    const del = document.createElement("button");
    del.className = "btn btn-danger";
    del.type = "button";
    del.textContent = "Delete";
    del.addEventListener("click", async () => {
      setMsg(appMsg, "");
      try {
        await deleteDoc(doc(db, "todos", t.id));
      } catch (err) {
        setMsg(appMsg, err?.message || "Delete failed", "error");
      }
    });

    li.appendChild(cb);
    li.appendChild(text);
    li.appendChild(del);
    todoList.appendChild(li);
  }
}

onAuthStateChanged(auth, (user) => {
  setMsg(authMsg, "");
  setMsg(appMsg, "");

  if (!user) {
    userEmail.textContent = "";
    signOutBtn.classList.add("hidden");
    authCard.classList.remove("hidden");
    appCard.classList.add("hidden");
    summaryBox.textContent = "No summary yet.";
    if (unsubscribeTodos) unsubscribeTodos();
    unsubscribeTodos = null;
    return;
  }

  userEmail.textContent = user.email || "";
  signOutBtn.classList.remove("hidden");
  authCard.classList.add("hidden");
  appCard.classList.remove("hidden");
  summaryBox.textContent = "No summary yet.";

  startTodosListener(user.uid);
});

onAuthStateChanged(auth, (user) => {
  setMsg(authMsg, "");
  setMsg(appMsg, "");

  if (!user) {
    userEmail.textContent = "";
    signOutBtn.classList.add("hidden");
    authCard.classList.remove("hidden");
    appCard.classList.add("hidden");
    summaryBox.textContent = "No summary yet.";
    if (unsubscribeTodos) unsubscribeTodos();
    unsubscribeTodos = null;
    return;
  }

  userEmail.textContent = user.email || "";
  signOutBtn.classList.remove("hidden");
  authCard.classList.add("hidden");
  appCard.classList.remove("hidden");
  summaryBox.textContent = "No summary yet.";

  startTodosListener(user.uid);
});

todoForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  setMsg(appMsg, "");
  summaryBox.textContent = "No summary yet.";

  const text = todoText.value.trim();
  if (!text) return;

  const u = requireUser();
  try {
    await addDoc(collection(db, "todos"), {
      uid: u.uid,
      text,
      done: false,
      createdAt: serverTimestamp(),
    });
    todoText.value = "";
    todoText.focus();
  } catch (err) {
    setMsg(appMsg, err?.message || "Add failed", "error");
  }
});

summarizeBtn.addEventListener("click", async () => {
  setMsg(appMsg, "");
  requireUser();
  summarizeBtn.disabled = true;
  summaryBox.textContent = "Summarizing…";

  try {
    const todos = currentTodos.map((t) => ({ text: t.text || "", done: !!t.done }));
    if (todos.length === 0) {
      summaryBox.textContent = "No todos to summarize.";
      return;
    }

    const openTodos = todos.filter((t) => !t.done).map((t) => t.text);
    const doneTodos = todos.filter((t) => t.done).map((t) => t.text);
    const prompt = `Summarize this todo list in 2-3 sentences. 
Open todos: ${openTodos.length > 0 ? openTodos.join(", ") : "none"}
Completed todos: ${doneTodos.length > 0 ? doneTodos.join(", ") : "none"}
Total: ${todos.length} todos (${openTodos.length} open, ${doneTodos.length} done)
Provide a brief, friendly summary.`;

    const result = await model.generateContent(prompt);
    const summary = result.response.text();
    summaryBox.textContent = summary || "No summary returned.";
  } catch (err) {
    summaryBox.textContent = "Summary failed.";
    setMsg(appMsg, err?.message || "Summary failed. Enable Firebase AI Logic in Console.", "error");
  } finally {
    summarizeBtn.disabled = false;
  }
});