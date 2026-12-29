let products = [];
let selectedCards = [];
let incomingCards = {};
let outgoingCards = {};
let currentSearchResults = [];
let cash_paid = 0;
let cash_received = 0;
let inventorySortColumn = null;
let inventorySortDirection = "asc";
let currentInventory = [];
let sellPlannerCards = [];
let sellPlannerSearchTerm = "";
let buyPercentage = 70;
let tradePercentage = 80;

async function loadData() {
    //update to data_local.txt later
    const response = await fetch(`data.txt?v=${Date.now()}`);
    const text = await response.text();
    const lines = text.split("\n").filter(line => line.trim() !== "");
    const currVersion = localStorage.getItem("dataVersion")

    let version = "unknown";

    // Check first line for version
    if (lines.length > 0 && lines[0].startsWith("#version=")) {
        version = lines[0].split("=")[1];
        lines.shift(); // remove version line
    }
    
    if (currVersion && currVersion !== version) {
        console.log("Data updated!");
    }
        
    products = text.split("\n")
        .filter(line => line.trim() !== "")
        .map(line => {
            const parts = line.split("|");
            return {
                name: parts[0],
                subtype: parts[1],
                price: Number(parts[2]),
                image: parts[3],
                cardNumber: parts[4], //unreliable
                rarity: parts[5],  //unreliable
                setName: parts[6],
                product_id: Number(parts[7])
            };
        });
    
    localStorage.setItem("dataVersion", version);
}

function renderSearch(searchResults) {
    const container = document.getElementById("searchResults");
    container.innerHTML = "";

    const transactionType =
        document.querySelector('input[name="transactionType"]:checked').value;

    searchResults.forEach(p => {
        const div = document.createElement("div");
        div.className = "card";

        // Top section: image + information
        const cardInfo = document.createElement("div");
        cardInfo.className = "card-info";

        const imageContainer = document.createElement("div");
        imageContainer.className = "card-image-container";

        const image = document.createElement("img");
        image.src = p.image;
        image.loading = "lazy";
        image.alt = p.name;
        image.className = "card-image";

        imageContainer.appendChild(image);

        const details = document.createElement("div");
        details.className = "card-details";

        details.innerHTML = `
            <div class="card-name">${p.name}</div>
            <div class="card-subtype">${p.subtype}</div>
            <div class="card-set">${p.setName}</div>
            <div class="card-price">$${Number(p.price).toFixed(2)}</div>
        `;

        cardInfo.appendChild(imageContainer);
        cardInfo.appendChild(details);

        div.appendChild(cardInfo);

        // Bottom section: transaction buttons
        const actions = document.createElement("div");
        actions.className = "card-actions";

        if (transactionType === "BUY") {
            const addButton = document.createElement("button");
            addButton.textContent = "Buy";

            addButton.addEventListener("click", () => {
                addCard(p, "IN", p.price);
            });

            actions.appendChild(addButton);
        }

        else if (transactionType === "SELL") {
            const addButton = document.createElement("button");
            addButton.textContent = "Sell";

            addButton.addEventListener("click", () => {
                addCard(p, "OUT", Math.round(p.price));
            });

            actions.appendChild(addButton);
        }

        else {
            const receiveButton = document.createElement("button");
            receiveButton.textContent = "Receive";

            receiveButton.addEventListener("click", () => {
                addCard(p, "IN", p.price);
            });

            const giveButton = document.createElement("button");
            giveButton.textContent = "Give";

            giveButton.addEventListener("click", () => {
                addCard(p, "OUT", Math.round(p.price));
            });

            actions.appendChild(receiveButton);
            actions.appendChild(giveButton);
        }

        div.appendChild(actions);

        container.appendChild(div);
    });
}
function getTransactionType() {
    return document.querySelector(
        'input[name="transactionType"]:checked'
    ).value;
}
function addCard(product, direction, value, condition) {
    const id = product.product_id;
    //const name = product.name;
    //const price = product.price;
    //const priceNum = parseFloat(price);
    const selected =
    direction === "IN"
        ? incomingCards
        : outgoingCards;
    //if (isNaN(priceNum)) return;
    const containerId =
    direction === "IN"
        ? "incomingCards"
        : "outgoingCards";
    const transactionType = getTransactionType();
    
    if (!selected[id]) {
        const card = {
            product: product,
            //name: name,
            //price: priceNum,
            //product_id: id,
            qty: 0,
            market_value: Number(product.price),
            condition: "NM",
            notes: "",
            hasOverride: false
        };

        card.value = direction === "IN"
            ? getDefaultCardValue(card, transactionType, direction)
            : Math.round(Number(value));
        
        selected[id] = card;
    }
    selected[id].qty++;

    refreshTransactionUI();
}

function removeCard(product,direction) {
    id=product.product_id;
    const selected =
    direction === "IN"
        ? incomingCards
        : outgoingCards;
    if (!selected[id]) return;
 
    selected[id].qty--;

    if (selected[id].qty <= 0) {
        delete selected[id];
    }
    refreshTransactionUI();
}
function refreshTransactionUI() {
    renderTransaction();
    updateTransactionTotals();
    updateTransactionPanelHeader();
}
function clearAll(){
    incomingCards = {};
    outgoingCards = {};
    updateTransactionTotals();
    renderTransactionCardList(outgoingCards,"outgoingCards","OUT");
    renderTransactionCardList(incomingCards,"incomingCards","IN");
    updateTransactionPanelHeader();
}

function roundToCents(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function updateTransactionTotals() {
    let incomingTotal = 0;
    let outgoingTotal = 0;
    let cashIncomingVal=0;
    let cashOutgoingVal=0
    const transactionType = getTransactionType();
    for (const id in incomingCards) {
        const card = incomingCards[id];
        incomingTotal += card.product.price * card.qty;
        cashIncomingVal += getCardVal(card, transactionType, "IN") * card.qty;
    }
    for (const id in outgoingCards) {
        const card = outgoingCards[id];
        outgoingTotal += card.product.price * card.qty;
        cashOutgoingVal += card.value * card.qty;
    }
    let tradeValue = incomingTotal * (tradePercentage / 100);
    let buyValue = incomingTotal * (buyPercentage / 100);
    let incomingValue=0;
    if (transactionType === "BUY") { 
        incomingValue=buyValue;
    }
    else if (transactionType === "TRADE")  {
        incomingValue=tradeValue;
    }
    let html = `
        <div class="summary-title">Summary</div>
        <table class="transaction-summary">
            <thead>
                <tr>
                    <th></th>
                    <th>Market</th>
                    <th>Value</th>
                </tr>
            </thead>

        <tbody>
    `;

    if (transactionType === "BUY" || transactionType === "TRADE") {
        html += `
            <tr>
                <td>Incoming</td>
                <td>$${incomingTotal.toFixed(2)}</td>
                <td>$${incomingValue.toFixed(2)}</td>
            </tr>
        `;
    }

    if (transactionType === "SELL" || transactionType === "TRADE") {
        html += `
            <tr>
                <td>Outgoing</td>
                <td>$${outgoingTotal.toFixed(2)}</td>
                <td>$${cashOutgoingVal.toFixed(2)}</td>
            </tr>    
        `;
    }
    html += `
            </tbody>
        </table>
    `;

    const tradeDifference = cashOutgoingVal-(Math.round(incomingValue));
    const absoluteDifference = Math.abs(tradeDifference);
    if (transactionType === "BUY") {
        cash_paid = Math.round(cashIncomingVal);
        cash_received = 0;
    }
    else if (transactionType === "SELL") {
        cash_received = Math.round(cashOutgoingVal);
        cash_paid = 0;
    }
    else if (transactionType === "TRADE") {
        if (tradeDifference > 0) {
            cash_received = tradeDifference;
            cash_paid = 0;
        }
        else if (tradeDifference < 0) {
            cash_paid = Math.abs(tradeDifference);
            cash_received = 0;
        }
        else {
            cash_paid = 0;
            cash_received = 0;
        }
    }
    if (transactionType === "TRADE") {
        if (tradeDifference > 0) {
            html += `
                <div class="trade-balance">
                    <div>Trade Balance</div>
                    <div class="trade-balance-amount">
                        You receive $${absoluteDifference} cash
                    </div>
                </div>
            `;
        }
        else if (tradeDifference < 0) {
            html += `
                <div class="trade-balance">
                    <div>Trade Balance</div>
                    <div class="trade-balance-amount">
                        You pay $${absoluteDifference} cash
                    </div>
                </div>
            `;
        }
        else {
            html += `
                <div class="trade-balance">
                    <div>Trade Balance</div>
                    <div class="trade-balance-amount">
                        Even trade
                    </div>
                </div>
            `;
        }
    }
    if (transactionType === "BUY") {
        html += `
        <div class="buy-balance">
            <div>Buy Balance</div>
                Pay them $${cash_paid} cash
            </div>
        </div>
    `;
    }
    if (transactionType === "SELL") {
        html += `
        <div class="sell-balance">
            <div>Sell Balance</div>
                Pay me $${cash_received} cash
            </div>
        </div>
    `;
    }
    document.getElementById("totals").innerHTML = html;
}

function normalize(text) {
    return text
        .toLowerCase()
        .replace(/[^\w\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}



function runSearch() {
    const input = document.getElementById("search");
    const value = input.value.toLowerCase();

    if (!value.trim()) return;

    const tokens = normalize(value).split(/\s+/);

    const filtered = products.filter(product => {
        const searchable = normalize(
            product.name + " " + product.setName
        );

        return tokens.every(token => searchable.includes(token));
    });

    // Build a set of product IDs currently in inventory.
    const inventoryProductIds = new Set(
        (currentInventory || []).map(item => Number(item.product_id))
    );

    // Inventory cards first, then highest market price within each group.
    filtered.sort((a, b) => {
        const aInStock = inventoryProductIds.has(Number(a.product_id));
        const bInStock = inventoryProductIds.has(Number(b.product_id));

        if (aInStock !== bInStock) {
            return aInStock ? -1 : 1;
        }

        return Number(b.price) - Number(a.price);
    });

    currentSearchResults = filtered;
    renderSearch(currentSearchResults);
}


function renderTransactionCardList(cards,containerId,direction){
    const container = document.getElementById(containerId);
    container.innerHTML = "";
    for (const id in cards){
        const card = cards[id];

        const div = document.createElement("div");
        div.className = "cart-item";

        const text = document.createElement("div");
        text.className = "cart-text";
        
        text.innerHTML = `
            <div class="card-name">${card.product.name}</div>
            <div class="card-meta">
                Qty: ${card.qty} | Market: $${(card.market_value).toFixed(2)}
            </div>
        `;

        const valueLabel = document.createElement("span");
        valueLabel.textContent = "Value: $";

        const valueInput = document.createElement("input");
        valueInput.type = "number";
        valueInput.step = "1";
        valueInput.min = "0";
        if (direction === "OUT") {
            valueInput.value = Math.round(card.value);
        } else {
            valueInput.value = roundToCents(card.value).toFixed(2);
        }
        valueInput.className = "value-input";
        valueInput.addEventListener("change", () => {
            card.value = Number(valueInput.value);
            card.hasOverride = true;
            refreshTransactionUI();
        });

        text.appendChild(valueLabel);
        text.appendChild(valueInput);

        const actions = document.createElement("div");
        actions.className = "cart-actions";

        const addBtn = document.createElement("button");
        addBtn.textContent = "+";
        addBtn.onclick = () => addCard(card.product,direction,card.value);

        const removeBtn = document.createElement("button");
        removeBtn.textContent = "-";
        removeBtn.onclick = () => removeCard(card.product,direction);

        actions.appendChild(addBtn);
        actions.appendChild(removeBtn);

        div.appendChild(text);
        div.appendChild(actions);
        container.appendChild(div);
    }
}
function renderTransaction() {
    renderTransactionCardList(incomingCards, "incomingCards", "IN");
    renderTransactionCardList(outgoingCards, "outgoingCards", "OUT");
}
function buildTransactionItems(cards, direction, transactionType) {

    const items = [];

    for (const card of Object.values(cards)) {

        for (let i = 0; i < card.qty; i++) {
            cardValue=getCardVal(card,transactionType,direction);
            items.push({
                product_id: card.product.product_id,
                direction: direction,
                condition: card.condition,          
                value: cardValue,
                market_value: card.market_value,
                notes: null
            });
        }
    }

    return items;
}
function getCardVal(card,transactionType,direction){
     if (direction === "IN" && !card.hasOverride) {
        return getDefaultCardValue(card, transactionType, direction);
    }

    // For an outgoing card, we need its stored acquisition value.
    // for anything with an override, use the override (stored in card.value)

    return Number(card.value);
}
function getDefaultCardValue(card, transactionType, direction) {
    const marketValue = Number(card.market_value);
    // don't round anything here - let the UI handle that part
    // we want the precision for card data
    if (direction === "IN" && transactionType === "BUY") {
        return marketValue * (buyPercentage / 100);
    }

    if (direction === "IN" && transactionType === "TRADE") {
        return marketValue * (tradePercentage / 100);
    }

    return marketValue;
}
async function saveTransaction() {
    const saveButton = document.getElementById("saveTransactionButton");
    const status = document.getElementById("transactionSaveStatus");

    const transactionType = getTransactionType();
    console.count("saveTransaction called");
    console.trace("saveTransaction caller");
    if (transactionType === "BUY" &&
        Object.keys(incomingCards).length === 0) {
        alert("Add at least one card.");
        return;
    }

    if (transactionType === "SELL" &&
        Object.keys(outgoingCards).length === 0) {
        alert("Add at least one card.");
        return;
    }

    if (transactionType === "TRADE" &&
        (Object.keys(incomingCards).length === 0 ||
         Object.keys(outgoingCards).length === 0)) {
        alert("Trades require at least one incoming and one outgoing card.");
        return;
    }

    const items = [
        ...buildTransactionItems(incomingCards, "IN", transactionType),
        ...buildTransactionItems(outgoingCards, "OUT", transactionType)
    ];

    const transaction = {
        transaction_type: transactionType,
        cash_received: cash_received,
        cash_paid: cash_paid,
        items: items,
        transaction_date: transactionDateInput.value
    };

    // Prevent another save while this one is running
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";
    status.textContent = "Saving transaction...";

    try {
        const response = await fetch("/api/transactions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(transaction)
        });

        if (response.ok) {
            status.textContent = "✓ Transaction saved";
            clearTransaction();

            try {
                const inventoryResponse = await fetch("/api/inventory");

                if (!inventoryResponse.ok) {
                    throw new Error("Failed to refresh inventory");
                }

                currentInventory = await inventoryResponse.json();
            } catch (error) {
                console.error("Inventory refresh error:", error);
            }
        }
        else {
            status.textContent = "✕ Failed to save transaction.";
        }
    }
    catch (error) {
        console.error("Error saving transaction:", error);
        status.textContent = "✕ Unable to save transaction.";
    }
    finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save Transaction";
    }
}
async function loadInventory() {
    showInventory();

    const response = await fetch("/api/inventory");
    const inventory = await response.json();

    renderInventory(inventory);
}
function showInventory() {
    switchTab("inventoryView", "inventoryTab");
}

function renderInventory(inventory) {
    const body = document.getElementById("inventoryBody");
    body.innerHTML = "";

    currentInventory = inventory;
    
    let totalMarket = 0;
    let totalProfit = 0;
    let totalAcquistionCost = 0;
    let totalMarketPast = 0;
    let totalCardCount = 0;

    const rows = [];

    for (const item of inventory) {
        const product = products.find(
            p => p.product_id === item.product_id
        );

        if (!product) {
            continue;
        }

        const marketPrice = Number(product.price);
        const value = Number(item.value);
        const profit = marketPrice - value;
        const market_val_in_past = Number(item.market_value);

        totalMarket += marketPrice;
        totalProfit += profit;
        totalAcquistionCost += value;
        totalMarketPast += market_val_in_past;
        totalCardCount += 1;

        rows.push({
            product,
            value,
            marketPrice,
            market_val_in_past,
            profit
        });
    }

    // Sort the rows if a column has been selected.
    if (inventorySortColumn !== null) {
        rows.sort((a, b) => {
            let comparison;

            switch (inventorySortColumn) {
                case 0: // Card
                    comparison = a.product.name.localeCompare(
                        b.product.name,
                        undefined,
                        { numeric: true, sensitivity: "base" }
                    );
                    break;

                case 1: // Set
                    comparison = a.product.setName.localeCompare(
                        b.product.setName,
                        undefined,
                        { numeric: true, sensitivity: "base" }
                    );
                    break;

                case 2: // Acquisition Cost
                    comparison = a.value - b.value;
                    break;

                case 3: // Market (now)
                    comparison = a.marketPrice - b.marketPrice;
                    break;

                case 4: // Market (then)
                    comparison =
                        a.market_val_in_past - b.market_val_in_past;
                    break;

                case 5: // Profit/Loss
                    comparison = a.profit - b.profit;
                    break;
            }

            return inventorySortDirection === "asc"
                ? comparison
                : -comparison;
        });
    }

    // Render sorted rows.
    for (const item of rows) {
        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${item.product.name}</td>
            <td>${item.product.setName}</td>
            <td>$${item.value.toFixed(2)}</td>
            <td>$${item.marketPrice.toFixed(2)}</td>
            <td>$${item.market_val_in_past.toFixed(2)}</td>
            <td>$${item.profit.toFixed(2)}</td>
        `;

        body.appendChild(row);
    }

    // Render totals.
    const footer = document.getElementById("inventoryTotals");

    footer.innerHTML = `
        <tr>
            <td colspan="1"><strong>Total</strong></td>
            <td><strong>${totalCardCount}</strong></td>
            <td><strong>$${totalAcquistionCost.toFixed(2)}</strong></td>
            <td><strong>$${totalMarket.toFixed(2)}</strong></td>
            <td><strong>$${totalMarketPast.toFixed(2)}</strong></td>
            <td><strong>$${totalProfit.toFixed(2)}</strong></td>
        </tr>
    `;

    updateInventorySortIndicators();
}
function sortInventory(column) {
    if (inventorySortColumn === column) {
        // Clicking the active column reverses its direction.
        inventorySortDirection =
            inventorySortDirection === "asc" ? "desc" : "asc";
    } else {
        // A new column starts in ascending order.
        inventorySortColumn = column;
        inventorySortDirection = "asc";
    }

    renderInventory(currentInventory);
}

function updateInventorySortIndicators() {
    const headers = document.querySelectorAll(
        "#inventoryTable thead th"
    );

    headers.forEach((header, index) => {
        // Remove any previous arrow.
        header.textContent = header.textContent
            .replace(/ [▲▼]$/, "");

        if (index === inventorySortColumn) {
            const arrow =
                inventorySortDirection === "asc" ? " ▲" : " ▼";

            header.textContent += arrow;
        }
    });
}

function updateTransactionUI() {

    const type = getTransactionType();

    document.getElementById("incomingPanel").style.display = "";
    document.getElementById("outgoingPanel").style.display = "";

    if (type === "BUY") {
        document.getElementById("outgoingPanel").style.display = "none";
    }
    else if (type === "SELL") {
        document.getElementById("incomingPanel").style.display = "none";
    }
    for (const id in incomingCards) {
        const card = incomingCards[id];

        if (!card.hasOverride) {
            card.value = getDefaultCardValue(card, type, "IN");
        }
    }
    //trades show both
    renderSearch(currentSearchResults);
    refreshTransactionUI();
}

function clearTransaction() {
    incomingCards = {};
    outgoingCards = {}
    cashPaid = 0;
    cashReceived = 0;
    buyPercentage = 70;
    tradePercentage = 80;
    document.getElementById("buy-percentage").value = 70;
    document.getElementById("trade-percentage").value = 80;
    renderTransaction();
    updateTransactionTotals();
    updateTransactionPanelHeader();
}

function showSearch() {
    switchTab("searchView", "searchTab");
}

async function loadTransactions() {
    const today = getLocalDateString();
    startDate = document.getElementById("transactionStartDate").value;
    endDate = document.getElementById("transactionEndDate").value;

    if (!startDate || !endDate) {
        alert("Please select both dates.");
        return;
    }
    if (startDate > endDate) {
        alert("Start date cannot be after end date.");
        return;
    }
    //const response = await fetch(`http://localhost:8000/api/transactions?start_date=${startDate}&end_date=${endDate}`);
    const response = await fetch(`/api/transactions?start_date=${startDate}&end_date=${endDate}`);

    if (!response.ok) {
        console.error("Failed to load transactions");
        return;
    }

    const transactions = await response.json();

    renderTransactions(transactions);
}
function renderTransactions(transactions) {
    const container = document.getElementById("transactionResults");
    const summary = document.getElementById("transactionSummary");
    const today = getLocalDateString();

    container.innerHTML = "";
    summary.innerHTML = "";

    if (transactions.length === 0) {
        container.textContent = "No transactions found.";
        return;
    }

    transactions.forEach(transaction => {
        const wrapper = document.createElement("div");
        wrapper.className = "transaction-entry";

        const header = document.createElement("button");
        header.className = "transaction-header";

        const cashText =
            transaction.cash_received > 0
                ? `Cash received: $${transaction.cash_received.toFixed(2)}`
                : transaction.cash_paid > 0
                    ? `Cash paid: $${transaction.cash_paid.toFixed(2)}`
                    : "No cash";
        const realizedProfit = getRealizedProfit(transaction);

        const profitText = realizedProfit !== null
            ? `Profit: ${formatProfit(realizedProfit)}`
            : "";

        header.innerHTML = `
            <span>
                <strong>${transaction.transaction_type}</strong>
                &nbsp; ${transaction.transaction_date}
            </span>

            <span>
                ${cashText}
                ${profitText ? ` | ${profitText}` : ""}
                &nbsp; ▼
            </span>
        `;

        const details = document.createElement("div");
        details.className = "transaction-details";
        details.style.display = "none";

        transaction.items.forEach(item => {
            const product = products.find(
                p => Number(p.product_id) === Number(item.product_id)
            );

            const itemDiv = document.createElement("div");
            itemDiv.className = "transaction-item";

            itemDiv.innerHTML = `
                <strong>
                    ${product ? product.name : `Unknown card (${item.product_id})`}
                </strong>

                <div>
                    ${item.direction}
                    | Market: $${Number(item.market_value).toFixed(2)}
                    | Value: $${Number(item.value).toFixed(2)}
                </div>
            `;

            details.appendChild(itemDiv);
        });

        header.addEventListener("click", () => {
            const isHidden = details.style.display === "none";

            details.style.display = isHidden ? "block" : "none";

            // Change arrow
            header.innerHTML = `
                <span>
                    <strong>${transaction.transaction_type}</strong>
                    &nbsp; ${transaction.transaction_date}
                </span>

                <span>
                    ${cashText}
                    ${profitText ? ` | ${profitText}` : ""}
                    &nbsp; ${isHidden ? "▲" : "▼"}
                </span>
            `;
        });

        wrapper.appendChild(header);
        wrapper.appendChild(details);

        container.appendChild(wrapper);
    });
    renderTransactionSummary(transactions);
}
function showTransactions() {
    switchTab("transactionsView", "transactionTab");
}
function renderTransactionSummary(transactions){
    let sales = 0;
    let inventoryAdded = 0;
    let cashPaidForInventory = 0;
    let tradeCashReceived = 0;
    let tradeCashPaid = 0;
    let tradeValueIn = 0;
    let tradeValueOut = 0;
    let realizedProfit = 0;

    for (const transaction of transactions) {

        // Actual cash received from selling cards
        if (transaction.transaction_type === "SELL") {
            sales += Number(transaction.cash_received);
            realizedProfit += getRealizedProfit(transaction);
        }

        // Actual cash paid/received as part of trades
        if (transaction.transaction_type === "TRADE") {
            tradeCashReceived += Number(transaction.cash_received);
            tradeCashPaid += Number(transaction.cash_paid);
        }

        // Inventory that came IN
        for (const item of transaction.items) {
            if (item.direction === "IN") {
                inventoryAdded += Number(item.market_value);
            }
            if (transaction.transaction_type === "TRADE") {
                if (item.direction === "IN") {
                    tradeValueIn += Number(item.value);
                }

                if (item.direction === "OUT") {
                    tradeValueOut += Number(item.value);
                }
            }
        }

        // Cash paid on purchases
        if (transaction.transaction_type === "BUY") {
            cashPaidForInventory += Number(transaction.cash_paid);
        }
    }

    const summary = document.getElementById("transactionSummary");

    summary.innerHTML = `
        <div class="transaction-summary">
            <div class="summary-title">Show Summary</div>

            <div class="summary-grid">
                <div>Sales</div>
                <div>$${sales.toFixed(2)}</div>

                <div>Realized Profit</div>
                <div>${formatProfit(realizedProfit)}</div>

                <div>Inventory Added (Market)</div>
                <div>$${inventoryAdded.toFixed(2)}</div>

                <div>Cash Paid for Inventory</div>
                <div>$${cashPaidForInventory.toFixed(2)}</div>

                <div>Trade Cash Received</div>
                <div>$${tradeCashReceived.toFixed(2)}</div>

                <div>Trade Cash Paid</div>
                <div>$${tradeCashPaid.toFixed(2)}</div>

                <div>Trade Value In</div>
                <div>$${tradeValueIn.toFixed(2)}</div>

                <div>Trade Value Out</div>
                <div>$${tradeValueOut.toFixed(2)}</div>
            </div>
        </div>
    `;    
}
function getRealizedProfit(transaction) {
    if (transaction.transaction_type !== "SELL") {
        return null;
    }

    const costBasis = transaction.items
        .filter(item => item.direction === "OUT")
        .reduce((total, item) => {
            return total + Number(item.acquisition_value || 0);
        }, 0);

    return Number(transaction.cash_received || 0) - costBasis;
}

function formatProfit(value) {
    return value < 0
        ? `-$${Math.abs(value).toFixed(2)}`
        : `+$${value.toFixed(2)}`;
}
function getLocalDateString() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}
function toggleTransactionPanel() {
    transactionPanel.classList.toggle("collapsed");

    const collapsed =
        transactionPanel.classList.contains("collapsed");

    transactionPanelToggle.textContent =
        collapsed ? "▲" : "▼";

    if (!collapsed && window.innerWidth <= 768) {
        setTimeout(() => {
            window.scrollTo({
                top: document.documentElement.scrollHeight,
                behavior: "smooth"
            });
        }, 50);
    }
}

function updateTransactionPanelHeader() {
    const title = document.getElementById("transactionPanelTitle");
    let count = 0;
    for (const id in incomingCards) {
        const card = incomingCards[id];
        count += card.qty;
    }
    for (const id in outgoingCards) {
        const card = outgoingCards[id];
        count += card.qty;
    }

    const transactionType =
        document.querySelector(
            'input[name="transactionType"]:checked'
        ).value;

    if (count === 0) {
        title.textContent = "Transaction";
        return;
    }

    if (transactionType === "TRADE") {
        // use whatever incoming/outgoing totals
        // your existing summary logic already calculates
        title.textContent =
            `TRADE · ${count} cards`;
    } else {
        title.textContent =
            `${transactionType} · ${count} cards`;
    }
}


//sell planner

async function loadSellPlanner() {
    const container = document.getElementById("sellPlannerResults");
    container.textContent = "Loading sell planner...";

    try {
        const response = await fetch("/api/sell_planner");

        if (!response.ok) {
            throw new Error("Failed to load sell planner data");
        }

        sellPlannerCards = await response.json();

        renderSellPlanner();
    } catch (error) {
        console.error("Sell Planner error:", error);
        container.textContent = "Unable to load sell planner.";
    }
}

function evaluateSellPlannerCards() {
    const threshold = Number(
        document.getElementById("sellProfitThreshold").value
    );

    const results = {
        case: [],
        binder: [],
        excluded: []
    };

    for (const card of sellPlannerCards) {
        const product = products.find(
            p => Number(p.product_id) === Number(card.product_id)
        );

        let reason = null;

        if (!product) {
            reason = "Product information unavailable";
        } else if (
            product.price === null ||
            product.price === undefined ||
            !Number.isFinite(Number(product.price))
        ) {
            reason = "Market price unavailable";
        } else if (!card.has_acquisition_record ||
                   card.acquisition_value === null ||
                   card.acquisition_value === undefined) {
            reason = "Acquisition cost unavailable";
        }

        if (reason) {
            results.excluded.push({
                ...card,
                product,
                reason
            });
            continue;
        }

        const acquisitionCost = Number(card.acquisition_value);
        const expectedSalePrice = Math.round(Number(product.price));

        if (acquisitionCost < 0) {
            results.excluded.push({
                ...card,
                product,
                reason: "Invalid acquisition cost"
            });
            continue;
        }

        if (expectedSalePrice <= 0) {
            results.excluded.push({
                ...card,
                product,
                reason: "Expected sale price is $0"
            });
            continue;
        }

        const profit = expectedSalePrice - acquisitionCost;

        // A free card has no meaningful percentage return.
        // It qualifies if it can be sold for a positive amount.
        const profitPercent = acquisitionCost === 0
            ? null
            : (profit / acquisitionCost) * 100;

        const eligible = acquisitionCost === 0
            ? true
            : profitPercent >= threshold;

        const evaluatedCard = {
            ...card,
            product,
            acquisitionCost,
            expectedSalePrice,
            profit,
            profitPercent,
            eligible
        };

        if (!eligible) {
            evaluatedCard.reason = "Below profit threshold";
            results.excluded.push(evaluatedCard);
        } else if (expectedSalePrice >= 10) {
            results.case.push(evaluatedCard);
        } else {
            results.binder.push(evaluatedCard);
        }
    }

    // Highest expected sale price first.
    results.case.sort(
        (a, b) => b.expectedSalePrice - a.expectedSalePrice
    );

    results.binder.sort(
        (a, b) => b.expectedSalePrice - a.expectedSalePrice
    );

    results.excluded.sort(
        (a, b) =>
            (b.expectedSalePrice || 0) - (a.expectedSalePrice || 0)
    );

    return results;
}

function renderSellPlanner() {
    const results = evaluateSellPlannerCards();

    renderSellPlannerSummary(results);
    renderSellPlannerLists(results);
}


function renderSellPlannerSummary(results) {
    const summary = document.getElementById("sellPlannerSummary");

    const allEligible = [
        ...results.case,
        ...results.binder
    ];

    const uniqueProducts = new Set(
        allEligible.map(card => card.product_id)
    );

    const totalProfit = allEligible.reduce(
        (total, card) => total + card.profit,
        0
    );

    summary.innerHTML = `
        <div class="sell-planner-top-layout">

            <div class="sell-planner-summary-panel">
                <div class="sell-planner-summary">
                    <div>
                        <strong>Eligible cards</strong>
                        <div>${allEligible.length}</div>
                        <small>${uniqueProducts.size} unique products</small>
                    </div>

                    <div>
                        <strong>Display case ($10+)</strong>
                        <div>${results.case.length}</div>
                    </div>

                    <div>
                        <strong>Binder (under $10)</strong>
                        <div>${results.binder.length}</div>
                    </div>

                    <div>
                        <strong>Excluded</strong>
                        <div>${results.excluded.length}</div>
                    </div>

                    <div>
                        <strong>Potential profit</strong>
                        <div>$${totalProfit.toFixed(2)}</div>
                    </div>
                </div>
            </div>

            <div class="sell-planner-search-panel">
                <h3>Search cards</h3>

                <div class="sell-planner-search-controls">
                    <input
                        type="text"
                        id="sellPlannerSearch"
                        placeholder="Search any card by name..."
                        value="${escapeSellPlannerHTML(sellPlannerSearchTerm)}"
                    >

                    <button
                        type="button"
                        id="sellPlannerSearchClear"
                    >Clear</button>
                </div>

                <div
                    id="sellPlannerSearchResults"
                    class="sell-planner-search-results"
                >
                    <div class="sell-planner-search-message">
                        Search for a card to see all matching copies.
                    </div>
                </div>
            </div>

        </div>
    `;

    const searchInput = document.getElementById("sellPlannerSearch");
    const clearButton = document.getElementById("sellPlannerSearchClear");

    searchInput.addEventListener("input", function() {
        sellPlannerSearchTerm = this.value;
        renderSellPlannerSearchTable(results);
    });

    clearButton.addEventListener("click", function() {
        sellPlannerSearchTerm = "";
        searchInput.value = "";
        renderSellPlannerSearchTable(results);
        searchInput.focus();
    });

    // Restore existing search results if the summary is redrawn.
    renderSellPlannerSearchTable(results);
}

function escapeSellPlannerHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}



function renderSellPlannerSearchTable(results) {
    const container = document.getElementById(
        "sellPlannerSearchResults"
    );

    if (!container) return;

    const searchTerm = sellPlannerSearchTerm.trim();

    if (!searchTerm) {
        container.innerHTML = `
            <div class="sell-planner-search-message">
                Search for a card to see all matching copies.
            </div>
        `;
        return;
    }

    // Use the same token-based matching as the main search.
    const tokens = normalize(searchTerm).split(/\s+/);

    // Include every copy, including excluded cards.
    const allCards = [
        ...results.case,
        ...results.binder,
        ...results.excluded
    ];

    const matchingCards = allCards.filter(card => {
        const name = card.product?.name || "";
        const setName = card.product?.setName || "";

        const searchable = normalize(name + " " + setName);

        return tokens.every(token => searchable.includes(token));
    });

    if (matchingCards.length === 0) {
        container.innerHTML = `
            <div class="sell-planner-search-message">
                No matching cards found.
            </div>
        `;
        return;
    }

    const formatMoney = value => {
        if (value === null || value === undefined ||
            !Number.isFinite(Number(value))) {
            return "—";
        }

        return "$" + Number(value).toFixed(2);
    };

    const formatPercent = value => {
        if (value === null || value === undefined ||
            !Number.isFinite(Number(value))) {
            return "N/A";
        }

        return Number(value).toFixed(1) + "%";
    };

    const rows = matchingCards.map(card => {
        const name = escapeSellPlannerHTML(
            card.product?.name || "Unknown card"
        );

        const setName = escapeSellPlannerHTML(
            card.product?.setName || "Unknown set"
        );

        const acquisition = formatMoney(card.acquisitionCost);
        const sale = formatMoney(card.expectedSalePrice);
        const profit = formatMoney(card.profit);
        const profitPercent = formatPercent(card.profitPercent);

        const eligible = card.eligible === true;

        const status = eligible
            ? "Sellable"
            : "Excluded";

        const reason = !eligible && card.reason
            ? ` — ${escapeSellPlannerHTML(card.reason)}`
            : "";

        return `
            <tr>
                <td>${name}</td>
                <td>${setName}</td>
                <td>${acquisition}</td>
                <td>${sale}</td>
                <td>${profit}</td>
                <td>${profitPercent}</td>
                <td>
                    <span class="${eligible
                        ? "sell-planner-status-eligible"
                        : "sell-planner-status-excluded"
                    }">
                        ${status}${reason}
                    </span>
                </td>
            </tr>
        `;
    }).join("");

    container.innerHTML = `
        <div class="sell-planner-search-count">
            ${matchingCards.length} matching copies
        </div>

        <div class="sell-planner-search-table-wrapper">
            <table class="sell-planner-search-table">
                <thead>
                    <tr>
                        <th>Card</th>
                        <th>Set</th>
                        <th>Acquisition</th>
                        <th>Expected sale</th>
                        <th>Profit</th>
                        <th>Profit %</th>
                        <th>Status</th>
                    </tr>
                </thead>

                <tbody>
                    ${rows}
                </tbody>
            </table>
        </div>
    `;
}



function renderSellPlannerLists(results) {
    const container = document.getElementById("sellPlannerResults");

    container.innerHTML = `
        <div class="sell-planner-bucket">
            <h3>Display Case ($10 and over)</h3>
            <div id="sellPlannerCase" class="sell-planner-card-list"></div>
        </div>

        <div class="sell-planner-bucket">
            <h3>Binder (under $10)</h3>
            <div id="sellPlannerBinder" class="sell-planner-card-list"></div>
        </div>

        <details class="sell-planner-excluded">
            <summary>
                Excluded Cards (${results.excluded.length})
            </summary>
            <div id="sellPlannerExcluded" class="sell-planner-card-list"></div>
        </details>
    `;

    renderSellPlannerCardList(
        "sellPlannerCase",
        results.case
    );

    renderSellPlannerCardList(
        "sellPlannerBinder",
        results.binder
    );

    renderSellPlannerCardList(
        "sellPlannerExcluded",
        results.excluded
    );
}

function renderSellPlannerCardList(containerId, cards) {
    const container = document.getElementById(containerId);
    container.innerHTML = "";

    if (cards.length === 0) {
        container.textContent = "No cards in this category.";
        return;
    }

    for (const card of cards) {
        const div = document.createElement("div");
        div.className = "card";

        // Top section: image + card information
        const cardInfo = document.createElement("div");
        cardInfo.className = "card-info";

        if (card.product?.image) {
            const imageContainer = document.createElement("div");
            imageContainer.className = "card-image-container";

            const image = document.createElement("img");
            image.src = card.product.image;
            image.loading = "lazy";
            image.alt = card.product.name || "Card image";
            image.className = "card-image";

            imageContainer.appendChild(image);
            cardInfo.appendChild(imageContainer);
        }

        const details = document.createElement("div");
        details.className = "card-details";

        const productName = card.product?.name ||
            `Unknown card (${card.product_id})`;

        const marketPrice = Number(card.product?.price);
        const hasMarketPrice =
            card.product?.price !== null &&
            card.product?.price !== undefined &&
            card.product?.price !== "" &&
            Number.isFinite(marketPrice);

        const expectedSale = Number.isFinite(card.expectedSalePrice)
            ? `$${card.expectedSalePrice.toFixed(2)}`
            : "N/A";

        const acquisition = Number.isFinite(card.acquisitionCost)
            ? `$${card.acquisitionCost.toFixed(2)}`
            : "N/A";

        const profit = Number.isFinite(card.profit)
            ? `$${card.profit.toFixed(2)}`
            : "N/A";

        let profitPercent = "N/A";

        if (card.acquisitionCost === 0 &&
            Number.isFinite(card.profit)) {
            profitPercent = "Free";
        } else if (Number.isFinite(card.profitPercent)) {
            profitPercent = `${card.profitPercent.toFixed(1)}%`;
        }

        details.innerHTML = `
            <div class="card-name">${productName}</div>
            <div class="card-meta">
                Market: ${hasMarketPrice
                    ? `$${marketPrice.toFixed(2)}`
                    : "N/A"}
            </div>
            <div class="card-meta">
                Expected sale: ${expectedSale}
            </div>
            <div class="card-meta">
                Acquisition: ${acquisition}
            </div>
            <div class="card-price">
                Profit: ${profit}
            </div>
            <div class="card-meta">
                Return: ${profitPercent}
            </div>
            ${card.reason
                ? `<div class="card-meta">${card.reason}</div>`
                : ""}
        `;

        cardInfo.appendChild(details);
        div.appendChild(cardInfo);

        // Open price history when the card is clicked.
        div.addEventListener("click", function() {
            showPriceHistory(card);
        });

        container.appendChild(div);
    }
}
function showSellPlanner() {
    switchTab("sellPlannerView", "sellPlannerTab");
    loadSellPlanner();
}
//price history
function closePriceHistory() {
    const overlay = document.getElementById("priceHistoryOverlay");

    if (overlay) {
        overlay.remove();
    }
}

async function showPriceHistory(card) {
    closePriceHistory();

    const product = card.product;
    const productId = card.product_id;
    const subtypeName = product?.subtype;

    if (!subtypeName) {
        alert("Unable to determine this card's subtype.");
        return;
    }

    // Create popup
    const overlay = document.createElement("div");
    overlay.id = "priceHistoryOverlay";
    overlay.className = "price-history-overlay";

    overlay.innerHTML = `
        <div class="price-history-modal">
            <div class="price-history-header">
                <div>
                    <h3 class="price-history-title"></h3>
                    <div class="card-meta"></div>
                </div>

                <button
                    class="price-history-close"
                    aria-label="Close"
                    onclick="closePriceHistory()"
                >&times;</button>
            </div>

            <div id="priceHistoryContent">
                <div class="price-history-message">
                    Loading price history...
                </div>
            </div>
        </div>
    `;

    // Close when clicking outside the popup
    overlay.addEventListener("click", function(event) {
        if (event.target === overlay) {
            closePriceHistory();
        }
    });

    document.body.appendChild(overlay);

    const modal = overlay.querySelector(".price-history-modal");

    modal.querySelector(".price-history-title").textContent =
        product?.name || "Unknown card";

    modal.querySelector(".card-meta").textContent =
        subtypeName;

    try {
        const params = new URLSearchParams({
            product_id: productId,
            subtype_name: subtypeName
        });

        const response = await fetch(
            `/api/price_history?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error("Failed to retrieve price history.");
        }

        const history = await response.json();

        // Ignore results if the popup was closed while loading.
        if (!document.getElementById("priceHistoryOverlay")) {
            return;
        }

        const content = document.getElementById("priceHistoryContent");

        if (!history || history.length === 0) {
            content.innerHTML = `
                <div class="price-history-message">
                    No historical prices have been recorded yet.
                </div>
            `;
            return;
        }

        renderPriceHistory(
            content,
            history,
            card.acquisition_date
        );

    } catch (error) {
        console.error("Price history error:", error);

        const content = document.getElementById("priceHistoryContent");

        if (content) {
            content.innerHTML = `
                <div class="price-history-message">
                    Unable to load price history.
                </div>
            `;
        }
    }
}



function renderPriceHistory(container, history, acquisitionDate) {
    const prices = history.map(row => ({
        date: row.price_date,
        price: Number(row.market_price)
    })).filter(row =>
        Number.isFinite(row.price)
    );

    if (prices.length === 0) {
        container.textContent = "No valid price records available.";
        return;
    }

    const values = prices.map(row => row.price);

    const current = values[values.length - 1];
    const first = values[0];
    const highest = Math.max(...values);
    const lowest = Math.min(...values);

    const change = first === 0
        ? null
        : ((current - first) / first) * 100;

    const changeText = change === null
        ? "N/A"
        : `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;

    const formatPrice = value =>
        "$" + value.toFixed(2);

    // Format dates as M/D/YY.
    const formatDate = dateString => {
        const d = new Date(dateString + "T00:00:00");

        return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(-2)}`;
    };

    // SVG graph dimensions.
    const width = 560;
    const height = 260;
    const left = 65;
    const right = 55;
    const top = 20;
    const bottom = 45;

    const graphWidth = width - left - right;
    const graphHeight = height - top - bottom;

    let minPrice = Math.min(...values);
    let maxPrice = Math.max(...values);

    // Give the graph some vertical breathing room.
    const padding = maxPrice === minPrice
        ? Math.max(0.01, maxPrice * 0.1)
        : (maxPrice - minPrice) * 0.15;

    minPrice = Math.max(0, minPrice - padding);
    maxPrice += padding;

    // Determine Y-axis decimal precision from the tick interval.
    const tickInterval = (maxPrice - minPrice) / 4;

    const decimalPlaces = Math.min(
        4,
        Math.max(
            0,
            -Math.floor(Math.log10(tickInterval))
        )
    );

    const formatAxisPrice = value =>
        "$" + value.toFixed(decimalPlaces);

    const points = prices.map((row, index) => {
        const x = prices.length === 1
            ? left + graphWidth / 2
            : left + (index / (prices.length - 1)) * graphWidth;

        const y = top + graphHeight -
            ((row.price - minPrice) / (maxPrice - minPrice)) *
            graphHeight;

        return { x, y, row };
    });

    const linePoints = points
        .map(point => `${point.x},${point.y}`)
        .join(" ");

    // Y-axis labels and gridlines.
    const yLabels = [0, 1, 2, 3, 4].map(i => {
        const value = maxPrice -
            (i / 4) * (maxPrice - minPrice);

        const y = top + (i / 4) * graphHeight;

        return `
            <line
                x1="${left}"
                y1="${y}"
                x2="${width - right}"
                y2="${y}"
                stroke="#ddd"
                stroke-dasharray="3 3"
            />
            <text
                x="${left - 8}"
                y="${y + 4}"
                text-anchor="end"
                font-size="11"
                fill="#666"
            >${formatAxisPrice(value)}</text>
        `;
    }).join("");

    // X-axis labels.
    // Anchor the first label left and the last label right
    // to prevent either from being cut off.
    const xLabels = points.length === 1
        ? `
            <text
                x="${points[0].x}"
                y="${height - 12}"
                text-anchor="middle"
                font-size="11"
                fill="#666"
            >${formatDate(points[0].row.date)}</text>
        `
        : `
            <text
                x="${points[0].x}"
                y="${height - 12}"
                text-anchor="start"
                font-size="11"
                fill="#666"
            >${formatDate(points[0].row.date)}</text>

            <text
                x="${points[points.length - 1].x}"
                y="${height - 12}"
                text-anchor="end"
                font-size="11"
                fill="#666"
            >${formatDate(points[points.length - 1].row.date)}</text>
        `;

    const circles = points.map(point => `
        <circle
            cx="${point.x}"
            cy="${point.y}"
            r="4"
            fill="#2563eb"
        >
            <title>${formatDate(point.row.date)}: ${formatPrice(point.row.price)}</title>
        </circle>
    `).join("");

    const acquisitionText = acquisitionDate
        ? `Acquired: ${formatDate(acquisitionDate)}`
        : "Acquisition date unavailable";

    container.innerHTML = `
        <div class="price-history-stats">
            <div class="price-history-stat">
                <strong>Latest price</strong>
                <span>${formatPrice(current)}</span>
            </div>

            <div class="price-history-stat">
                <strong>Change since first record</strong>
                <span>${changeText}</span>
            </div>

            <div class="price-history-stat">
                <strong>Highest price</strong>
                <span>${formatPrice(highest)}</span>
            </div>

            <div class="price-history-stat">
                <strong>Lowest price</strong>
                <span>${formatPrice(lowest)}</span>
            </div>
        </div>

        <div class="price-history-chart">
            <svg
                viewBox="0 0 ${width} ${height}"
                xmlns="http://www.w3.org/2000/svg"
            >
                ${yLabels}

                <polyline
                    points="${linePoints}"
                    fill="none"
                    stroke="#2563eb"
                    stroke-width="3"
                    stroke-linejoin="round"
                    stroke-linecap="round"
                />

                ${circles}
                ${xLabels}
            </svg>
        </div>

        <div class="price-history-hint">
            ${acquisitionText}
            <br>
            ${prices.length} weekly price records
            · ${formatDate(prices[0].date)} to ${formatDate(prices[prices.length - 1].date)}
        </div>
    `;
}



function switchTab(viewId, tabId) {
    const views = [
        "searchView",
        "inventoryView",
        "transactionsView",
        "sellPlannerView"
    ];

    const tabs = [
        "searchTab",
        "inventoryTab",
        "transactionTab",
        "sellPlannerTab"
    ];

    // Hide all views
    for (const id of views) {
        document.getElementById(id).style.display = "none";
    }

    // Deactivate all tabs
    for (const id of tabs) {
        document.getElementById(id).classList.remove("activeTab");
    }

    // Show selected view and activate selected tab
    document.getElementById(viewId).style.display = "block";
    document.getElementById(tabId).classList.add("activeTab");
}

function setupPricingListeners() {
    document.getElementById("buy-percentage").addEventListener("change", function () {
        const value = Number(this.value);

        if (this.value === "" || isNaN(value) || value < 0 || value > 100) {
            this.value = buyPercentage;
            return;
        }

        buyPercentage = value;
        updateTransactionUI();
    });

    document.getElementById("trade-percentage").addEventListener("change", function () {
        const value = Number(this.value);

        if (this.value === "" || isNaN(value) || value < 0 || value > 100) {
            this.value = tradePercentage;
            return;
        }

        tradePercentage = value;
        updateTransactionUI();
    });
}

document.getElementById("search").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        runSearch();
    }
});

document.getElementById("searchBtn").addEventListener("click", runSearch);
document.getElementById("inventoryTab").addEventListener("click", loadInventory);

document.getElementById("searchTab").addEventListener("click", showSearch);
//document.getElementById("saveTransactionButton").addEventListener("click", saveTransaction);
document.getElementById("sellPlannerTab").addEventListener("click", showSellPlanner);
document.getElementById("transactionTab").addEventListener("click", showTransactions);
document.getElementById("loadTransactionsButton").addEventListener("click", loadTransactions);
const today=getLocalDateString();
const transactionDateInput = document.getElementById("transactionDate");
document.getElementById("transactionStartDate").value  = today;
document.getElementById("transactionEndDate").value  = today;
transactionDateInput.value = today;

document.getElementById("sellProfitThreshold").addEventListener("change", renderSellPlanner);

const transactionPanel =
    document.getElementById("transactionPanel");

const transactionPanelHeader =
    document.getElementById("transactionPanelHeader");

const transactionPanelToggle =
    document.getElementById("transactionPanelToggle");

transactionPanelHeader.addEventListener("click",toggleTransactionPanel);


startDateInput = document.getElementById("transactionStartDate");
endDateInput = document.getElementById("transactionEndDate");
setupPricingListeners();
startDateInput.addEventListener("change", () => {
    if (!endDateInput.value) {
        endDateInput.value = startDateInput.value;
    }
});

endDateInput.addEventListener("change", () => {
    if (!startDateInput.value) {
        startDateInput.value = endDateInput.value;
    }
});

//document.getElementById("clearBtn").addEventListener("click", clearAll);

// init
window.onload = async function () {
    updateTransactionUI();

    await loadData();

    try {
        const inventoryResponse = await fetch("/api/inventory");

        if (!inventoryResponse.ok) {
            throw new Error("Failed to load inventory");
        }

        currentInventory = await inventoryResponse.json();
    } catch (error) {
        console.error("Initial inventory load error:", error);
    }
};
