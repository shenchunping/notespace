import { languages } from "@codemirror/language-data";

const CODES = [
	"C",
	"C++",
	"C#",
	"CSS",
	"Dart",
	"Dockerfile",
	"Go",
	"Groovy",
	"HTML",
	"Java",
	"JavaScript",
	"JSON",
	"JSX",
	"Kotlin",
	"LESS",
	"Lua",
	"Markdown",
	"Nginx",
	"Objective-C",
	"PHP",
	"PowerShell",
	"Python",
	"R",
	"Ruby",
	"Rust",
	"Sass",
	"Scala",
	"SCSS",
	"Shell",
	"SQL",
	"Swift",
	"TSX",
	"TypeScript",
	"TOML",
	"Vue",
	"XML",
	"YAML",
	"CMake",
	"Perl",
	"Julia",
	"Haskell",
	"Clojure",
	"Erlang",
];

export const CODE_LANGUAGES = CODES.map((name) =>
	languages.find((item) => item.name === name),
).filter(Boolean);

export const codeLanguageDescriptions = CODE_LANGUAGES;

function matchesName(item, name) {
	if (item.name.toLowerCase() === name) return true;
	return (item.alias || []).some((alias) => alias.toLowerCase() === name);
}

export function isCodeLanguage(name) {
	const value = String(name ?? "").trim().toLowerCase();
	if (!value) return false;
	return CODE_LANGUAGES.some((item) => matchesName(item, value));
}
