// Small helpers shared by the other files

// Fetch a JSON file and pass the data to callback
export function fetchJSON(url, callback) {
    fetch(url)
        .then(response => response.json())
        .then(data => {
            callback(data);
        })
        .catch(error => {
            console.error("Error fetching JSON: ", error);
        });
}
