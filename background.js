// background.js

// --- Helper: Get Settings ---
const getSettings = async () => {
    return new Promise((resolve) => {
        chrome.storage.sync.get(
            {
                provider: 'openai',
                apiKey: '',
                apiEndpoint: 'https://api.openai.com/v1/chat/completions',
                modelName: 'gpt-4o', // Legacy fallback
                geminiModel: 'gemini-1.5-flash',
                openaiModel: 'gpt-4o',
                vaultName: '',
                folderName: '',
                customPrompt: ''
            },
            (items) => resolve(items)
        );
    });
};

// --- Helper: Call LLM API ---
const analyzeTextWithAI = async (text, settings) => {
    if (!settings.apiKey) throw new Error("API Key is missing.");

    // Truncate text to avoid token limits (rough safety net)
    const truncatedText = text.slice(0, 15000);

    const defaultSystemPrompt = `
  以下のテキストを分析し、Markdown形式で要約を出力してください。
  
  Format:
  ### 【要約】
  (3行程度の要約)
  
  ### 【辛口（批判的視点）】
  (批判的な分析、懸念点)
  
  ### 【甘口（肯定的視点）】
  (肯定的な分析、メリット)
  
  ### 【教育利用の可能性】
  (高校教育、学校運営、またはICTサポートへの活用アイデア)`;

    // Use custom prompt if set, otherwise default
    const systemPrompt = (settings.customPrompt && settings.customPrompt.trim() !== '')
        ? settings.customPrompt
        : defaultSystemPrompt;

    const fullPrompt = `${systemPrompt}\n\n---\n\nText to analyze:\n${truncatedText}`;

    try {
        let response;
        let resultText = "";

        if (settings.provider === 'gemini') {
            // --- GEMINI API ---
            const model = settings.geminiModel || settings.modelName || 'gemini-1.5-flash';
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${settings.apiKey}`;

            response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: fullPrompt }] }]
                })
            });

            if (!response.ok) {
                const err = await response.text();
                throw new Error(`Gemini API Error: ${response.status} - ${err}`);
            }

            const data = await response.json();
            if (data.candidates && data.candidates[0].content) {
                resultText = data.candidates[0].content.parts[0].text;
            } else {
                throw new Error("Gemini response missing candidates.");
            }

        } else {
            // --- OPENAI COMPATIBLE API ---
            const model = settings.openaiModel || settings.modelName || 'gpt-4o';

            response = await fetch(settings.apiEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${settings.apiKey}`
                },
                body: JSON.stringify({
                    model: model,
                    messages: [{ role: "user", content: fullPrompt }]
                })
            });

            if (!response.ok) {
                throw new Error(`API Error: ${response.status}`);
            }

            const data = await response.json();
            resultText = data.choices[0].message.content;
        }

        return resultText;

    } catch (e) {
        console.error("AI Analysis Failed:", e);
        return "*(Analysis failed: " + e.message + ")*";
    }
};

// --- Helper: Construct Obsidian URI ---
const saveToObsidian = (vaultName, folderName, content) => {
    if (!vaultName) {
        console.error("Vault Name is missing.");
        chrome.runtime.sendMessage({ action: 'error', message: 'Set Vault Name in options.' });
        return;
    }

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
    let fileName = `${dateStr}ブラウザタブ要約.md`;

    // Prepend folder if exists
    if (folderName && folderName.trim() !== '') {
        // Normalize backslashes to forward slashes and remove trailing slash
        const cleanFolder = folderName.replace(/\\/g, '/').replace(/\/$/, '');
        fileName = `${cleanFolder}/${fileName}`;
    }

    // Encode content
    const encodedContent = encodeURIComponent(content);
    const encodedVault = encodeURIComponent(vaultName);
    const encodedFile = encodeURIComponent(fileName);

    // Use 'file' parameter instead of 'name' to ensuring path handling
    const uri = `obsidian://new?vault=${encodedVault}&file=${encodedFile}&content=${encodedContent}`;

    chrome.tabs.create({ url: uri });
};

// --- Message Listener ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'quickSave') {
        handleQuickSave(message.tabIds);
    } else if (message.action === 'analyze') {
        handleAnalyze(message.tabIds);
    }
});

// --- Handlers ---

const handleQuickSave = async (tabIds) => {
    const settings = await getSettings();
    let markdown = `# Quick Save (${new Date().toLocaleString()})\n\n`;

    for (const id of tabIds) {
        try {
            const tab = await chrome.tabs.get(id);
            markdown += `- [${tab.title}](${tab.url})\n`;
        } catch (e) {
            console.error("Tab access error", e);
        }
    }

    saveToObsidian(settings.vaultName, settings.folderName, markdown);
};

const handleAnalyze = async (tabIds) => {
    const settings = await getSettings();
    const total = tabIds.length;
    let completed = 0;

    let fullReport = `# AI Analysis Report (${new Date().toLocaleString()})\n\n`;

    // Notify Start
    chrome.runtime.sendMessage({ action: 'progress', current: 0, total: total, status: 'Starting...' });

    for (const id of tabIds) {
        try {
            const tab = await chrome.tabs.get(id);

            // Extract Text
            let pageText = "";
            try {
                const injection = await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: () => document.body.innerText
                });
                if (injection && injection[0]) {
                    pageText = injection[0].result;
                }
            } catch (scriptError) {
                console.warn(`Script injection failed for ${tab.url}:`, scriptError);
                // If cannot extract (e.g. chrome:// URL or restricted), skip AI or use partial info
            }

            let analysis = "";
            if (pageText && pageText.trim().length > 50) {
                // Call AI
                chrome.runtime.sendMessage({ action: 'progress', current: completed, total: total, status: `Analyzing: ${tab.title.slice(0, 20)}...` });
                analysis = await analyzeTextWithAI(pageText, settings);
            } else {
                analysis = "*(Content too short or inaccessible)*";
            }

            fullReport += `## [${tab.title}](${tab.url})\n\n${analysis}\n\n---\n\n`;

        } catch (e) {
            console.error("Error processing tab " + id, e);
            fullReport += `## Error processing tab ${id}\n${e.message}\n\n`;
        }

        completed++;
        chrome.runtime.sendMessage({ action: 'progress', current: completed, total: total });
    }

    saveToObsidian(settings.vaultName, settings.folderName, fullReport);
};
