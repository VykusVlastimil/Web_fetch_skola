const emailForm = document.querySelector("#email-form");
const emailInput = document.querySelector("#email-input");
const emailSubmit = document.querySelector("#email-submit");
const emailList = document.querySelector("#email-list");
const emailStatus = document.querySelector("#email-status");

function setStatus(message) {
    emailStatus.textContent = message;
}

function renderEmails(emails) {
    emailList.replaceChildren();

    for (const entry of emails) {
        const row = document.createElement("li");
        row.className = "email-entry";

        const address = document.createElement("span");
        address.className = "email-entry-address";
        address.textContent = entry.email;

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "buttonhl email-delete";
        deleteButton.textContent = "Smazat";
        deleteButton.addEventListener("click", () => deleteEmail(entry.id, deleteButton));

        row.append(address, deleteButton);
        emailList.append(row);
    }
}

async function loadEmails() {
    const response = await fetch("/api/emails");
    if (!response.ok) {
        throw new Error("E-maily se nepodařilo načíst.");
    }

    renderEmails(await response.json());
}

async function deleteEmail(id, button) {
    button.disabled = true;
    setStatus("Mažu e-mail…");

    try {
        const response = await fetch(`/api/emails/${encodeURIComponent(id)}`, {
            method: "DELETE",
        });
        if (!response.ok) {
            throw new Error("E-mail se nepodařilo smazat.");
        }

        await loadEmails();
        setStatus("E-mail byl smazán.");
    } catch (error) {
        button.disabled = false;
        setStatus(`${error.message} Zkontrolujte, že běží server.`);
    }
}

emailForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    emailSubmit.disabled = true;
    setStatus("Ukládám e-mail…");

    try {
        const response = await fetch("/api/emails", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: emailInput.value.trim() }),
        });
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "E-mail se nepodařilo uložit.");
        }

        emailForm.reset();
        try {
            await loadEmails();
        } catch {
            setStatus("E-mail byl uložen, ale seznam se nepodařilo znovu načíst.");
            return;
        }
        setStatus("E-mail byl uložen.");
    } catch (error) {
        setStatus(error.message);
    } finally {
        emailSubmit.disabled = false;
    }
});

loadEmails().catch((error) => {
   setStatus(`${error.message} Zkontrolujte, že běží server.`);
});
