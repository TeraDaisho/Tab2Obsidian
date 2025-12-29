// Minimal content script to extract text
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "extractText") {
        // Basic text extraction. 
        // In a real app, might want to use Readability.js or similar to remove nav/ads.
        const text = document.body.innerText;
        sendResponse({ text: text });
    }
});
