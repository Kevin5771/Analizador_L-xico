const KEYWORDS = new Set([
    "if", "else", "while", "for", "do", "return", "break", "continue",
    "int", "float", "double", "char", "bool", "void", "string",
    "true", "false", "print", "const", "let", "var", "function"
]);

// Longest match primero
const OPERATORS = [
    "===", "!==", "==", "!=", "<=", ">=", "&&", "||", "++", "--",
    "+=", "-=", "*=", "/=", "%=", "=>",
    "+", "-", "*", "/", "%", "=", "<", ">", "!", "&", "|", "^", "~", "?"
];

const DELIMS = new Set(["(", ")", "{", "}", "[", "]", ";", ",", ".", ":"]);

const isAlpha = (ch) => /[A-Za-z_$]/.test(ch);
const isAlnum = (ch) => /[A-Za-z0-9_$]/.test(ch);
const isDigit = (ch) => /[0-9]/.test(ch);

function escapeHtml(s) {
    return String(s)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function tagClass(token) {
    switch (token) {
        case "KW": return "t-kw";
        case "ID": return "t-id";
        case "INT": return "t-int";
        case "FLOAT": return "t-float";
        case "STR": return "t-str";
        case "OP": return "t-op";
        case "DELIM": return "t-del";
        default: return "t-err";
    }
}

// =========================
// Analizador léxico (con preview sin comentarios)
// =========================
function lex(input) {
    const tokens = [];
    const errors = [];
    let preview = ""; // código sin comentarios

    let i = 0, line = 1, col = 1;

    const peek = (n = 0) => input[i + n] ?? "";
    const pos = () => ({ line, col });
    const advance = () => {
        const ch = input[i++] ?? "";
        // Para preview: solo añadimos lo que NO sea comentario (lo controlamos en los bloques)
        if (ch === "\n") { line++; col = 1; }
        else col++;
        return ch;
    };

    const pushToken = (lexeme, token, at) => tokens.push({ lexeme, token, at });

    while (i < input.length) {
        let ch = peek();

        // Whitespace: se conserva en preview
        if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
            preview += advance();
            continue;
        }

        // Comentario de línea //
        if (ch === "/" && peek(1) === "/") {
            // Consumimos //, pero NO lo agregamos al preview
            advance(); advance();
            while (i < input.length && peek() !== "\n") advance();
            continue;
        }

        // Comentario de bloque /* ... */
        if (ch === "/" && peek(1) === "*") {
            const start = pos();
            advance(); advance();
            let closed = false;
            while (i < input.length) {
                if (peek() === "*" && peek(1) === "/") {
                    advance(); advance();
                    closed = true;
                    break;
                }
                advance();
            }
            if (!closed) {
                errors.push({ type: "UnclosedBlockComment", message: "Comentario de bloque sin cerrar", at: start });
                pushToken("/* ...", "ERROR", start);
            }
            continue;
        }

        // String "..." o '...'
        if (ch === '"' || ch === "'") {
            const quote = ch;
            const start = pos();
            let lexeme = "";
            lexeme += advance(); // abre comilla
            preview += lexeme[0]; // agregamos a preview

            let closed = false;
            while (i < input.length) {
                const c = peek();
                if (c === "\\") { // escape: \" \n etc (2 chars)
                    const a = advance(); // \
                    const b = i < input.length ? advance() : "";
                    lexeme += a + b;
                    preview += a + b;
                    continue;
                }
                if (c === quote) {
                    const q = advance();
                    lexeme += q;
                    preview += q;
                    closed = true;
                    break;
                }
                if (c === "\n") {
                    // no permitimos string multi-línea aquí
                    break;
                }
                const t = advance();
                lexeme += t;
                preview += t;
            }

            if (!closed) {
                errors.push({ type: "UnclosedString", message: "String sin cerrar", at: start });
                pushToken(lexeme, "ERROR", start);
            } else {
                pushToken(lexeme, "STR", start);
            }
            continue;
        }

        // Identificador / Keyword
        if (isAlpha(ch)) {
            const start = pos();
            let lexeme = "";
            while (i < input.length && isAlnum(peek())) {
                lexeme += advance();
            }
            preview += lexeme;
            pushToken(lexeme, KEYWORDS.has(lexeme) ? "KW" : "ID", start);
            continue;
        }

        // Número: INT o FLOAT
        // Soporta: 12, 3.14, .5, 10.
        if (isDigit(ch) || (ch === "." && isDigit(peek(1)))) {
            const start = pos();
            let lexeme = "";
            let isFloat = false;

            if (ch === ".") {
                // .5
                lexeme += advance(); // '.'
                isFloat = true;
                while (i < input.length && isDigit(peek())) lexeme += advance();
            } else {
                // 12 o 12.34 o 10.
                while (i < input.length && isDigit(peek())) lexeme += advance();

                if (peek() === ".") {
                    isFloat = true;
                    lexeme += advance(); // '.'
                    while (i < input.length && isDigit(peek())) lexeme += advance();
                }
            }

            preview += lexeme;
            pushToken(lexeme, isFloat ? "FLOAT" : "INT", start);
            continue;
        }

        // Operador (longest match)
        {
            const start = pos();
            let matched = "";
            for (const op of OPERATORS) {
                if (input.startsWith(op, i)) { matched = op; break; }
            }
            if (matched) {
                for (let k = 0; k < matched.length; k++) advance();
                preview += matched;
                pushToken(matched, "OP", start);
                continue;
            }
        }

        // Delimitador
        if (DELIMS.has(ch)) {
            const start = pos();
            const lexeme = advance();
            preview += lexeme;
            pushToken(lexeme, "DELIM", start);
            continue;
        }

        // Desconocido
        {
            const start = pos();
            const lexeme = advance();
            preview += lexeme;
            errors.push({ type: "UnknownChar", message: `Carácter desconocido: ${JSON.stringify(lexeme)}`, at: start });
            pushToken(lexeme, "ERROR", start);
            continue;
        }
    }

    return { tokens, errors, preview };
}

// =========================
// UI
// =========================
const $code = document.getElementById("code");
const $filter = document.getElementById("filter");
const $out = document.getElementById("out");
const $previewOut = document.getElementById("previewOut");
const $errorsBox = document.getElementById("errorsBox");
const $summaryText = document.getElementById("summaryText");

const $pillTokens = document.getElementById("pillTokens");
const $pillErrors = document.getElementById("pillErrors");

const $btnAnalyze = document.getElementById("btnAnalyze");
const $btnExample = document.getElementById("btnExample");
const $btnCopy = document.getElementById("btnCopy");
const $btnClear = document.getElementById("btnClear");

let last = { tokens: [], errors: [], preview: "" };

function setStats(tokensCount, errorsCount) {
    $pillTokens.innerHTML = `<span class="dot"></span> Tokens: ${tokensCount}`;
    $pillErrors.innerHTML = `<span class="dot ${errorsCount ? "bad" : "good"}"></span> Errores: ${errorsCount}`;
}

function renderErrors(errors) {
    if (!errors.length) {
        $errorsBox.style.display = "none";
        $errorsBox.innerHTML = "";
        return;
    }
    $errorsBox.style.display = "block";
    $errorsBox.className = "errors";
    $errorsBox.innerHTML = `
        <b>Errores detectados (${errors.length}):</b><br/>
        ${errors.map(e => `• ${escapeHtml(e.message)} (L${e.at.line}:C${e.at.col})`).join("<br/>")}
      `;
}

function renderPreview(previewText) {
    const safe = escapeHtml(previewText);
    $previewOut.innerHTML = `<tr><td class="mono" style="white-space:pre">${safe}</td></tr>`;
}

function renderTable(tokens, filterText) {
    const q = (filterText || "").trim().toLowerCase();
    const filtered = !q ? tokens : tokens.filter(t =>
        String(t.lexeme).toLowerCase().includes(q) || String(t.token).toLowerCase().includes(q)
    );

    if (!filtered.length) {
        $out.innerHTML = `<tr><td colspan="4" class="small">No hay resultados para el filtro actual.</td></tr>`;
        return;
    }

    $out.innerHTML = filtered.map((t, idx) => {
        const position = `L${t.at.line}:C${t.at.col}`;
        return `
          <tr>
            <td class="mono">${escapeHtml(t.lexeme)}</td>
            <td><span class="tag ${tagClass(t.token)}">${escapeHtml(t.token)}</span></td>
            <td class="pos">${position}</td>
            <td class="pos">${idx + 1}</td>
          </tr>
        `;
    }).join("");
}

function renderSummary(tokens) {
    const counts = tokens.reduce((acc, t) => {
        acc[t.token] = (acc[t.token] || 0) + 1;
        return acc;
    }, {});
    const ordered = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    if (!ordered.length) {
        $summaryText.textContent = "";
        return;
    }
    $summaryText.innerHTML = `
        <b>Resumen:</b>
        ${ordered.map(([k, v]) => `<span class="tag ${tagClass(k)}" style="margin-left:6px">${k}: ${v}</span>`).join(" ")}
      `;
}

function analyze() {
    last = lex($code.value);
    setStats(last.tokens.length, last.errors.length);
    renderErrors(last.errors);
    renderPreview(last.preview);
    renderTable(last.tokens, $filter.value);
    renderSummary(last.tokens);
}

function clearAll() {
    $code.value = "";
    $filter.value = "";
    last = { tokens: [], errors: [], preview: "" };
    setStats(0, 0);
    renderErrors([]);
    $previewOut.innerHTML = `<tr><td class="small">Presiona <b>Analizar</b> para ver la salida.</td></tr>`;
    $out.innerHTML = `<tr><td colspan="4" class="small">Presiona <b>Analizar</b> para generar tokens.</td></tr>`;
    $summaryText.textContent = "";
}

function example() {
    $code.value =
        `// Programa de ejemplo
int a = 10;
float b = 3.14;

/* Comentario de bloque
   de varias líneas */

if (a >= 10 && b != 0) {
  print("hola // esto NO es comentario dentro de string");
  a += 1;
  b = .5 + 10.;
}`;
    analyze();
}

async function copyTokens() {
    if (!last.tokens.length) {
        alert("Primero presiona Analizar para generar tokens.");
        return;
    }
    // Formato bonito para reporte
    const lines = last.tokens.map(t =>
        `${t.lexeme}\t->\t${t.token}\t(L${t.at.line}:C${t.at.col})`
    ).join("\n");
    try {
        await navigator.clipboard.writeText(lines);
        alert("Tokens copiados al portapapeles ✅");
    } catch {
        alert("No pude copiar automáticamente. (Tu navegador bloqueó el portapapeles)");
    }
}

$btnAnalyze.addEventListener("click", analyze);
$btnExample.addEventListener("click", example);
$btnCopy.addEventListener("click", copyTokens);
$btnClear.addEventListener("click", clearAll);
$filter.addEventListener("input", () => renderTable(last.tokens, $filter.value));

// Estado inicial
example();