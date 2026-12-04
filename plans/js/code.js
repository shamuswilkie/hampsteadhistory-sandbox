const MIN_YEAR = 1800;
const MAX_YEAR = 2100;

var minYear = MIN_YEAR;
var maxYear = MAX_YEAR;

var hampsteadPlansData;

function FetchJSON(url) {
    fetch(url)
        .then(response => response.json())
        .then(data => {
            hampsteadPlansData = data;
            HampsteadPlansDataLoaded();
        })
        .catch(error => {
            console.error("Error fetching JSON: ", error);
        });
}

FetchJSON('data/HampsteadPlans.geojson');

function HampsteadPlansDataLoaded() {

    // Map

    const map = L.map('map').setView([42.886, -71.173], 14);
    L.control.locate().addTo(map);

    // Slider

    var slider = document.getElementById('slider');
    noUiSlider.create(slider, {
        range: {
            'min': [MIN_YEAR],
            'max': [MAX_YEAR]
        },
        orientation: 'vertical',
        pips: {
            mode: 'values',
            values: [1860, 1870, 1880, 1890,
                     1900, 1910, 1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990,
                     2000, 2010, 2020]
        },
        start: [1860, 2023],
        step: 1,
        connect: true,
        tooltips: true
    });

    // ESRI Basemaps

    const apiKey = "AAPK2c931d6d2e7446b0b0e94be61e215b65pUaSLONFZnSdiBijCSI6pJck6ve_7CGCdQcO0-tE58DZlFz1tuy5E9bd1ccm0lIB";

    function getV2Basemap(style) {
        return L.esri.Vector.vectorBasemapLayer(style, {
            apikey: apiKey,
            version: 2
        })
    }

    const basemapLayers = {
        "arcgis/navigation": getV2Basemap("arcgis/navigation"),
        "arcgis/imagery": getV2Basemap("arcgis/imagery").addTo(map),
        "arcgis/topographic": getV2Basemap("arcgis/topographic"),
        "arcgis/terrain": getV2Basemap("arcgis/terrain"),
        "arcgis/light-gray": getV2Basemap("arcgis/light-gray"),
        "arcgis/dark-gray": getV2Basemap("arcgis/dark-gray"),
        "arcgis/hillshade (light)": getV2Basemap("arcgis/hillshade/light"),
        "arcgis/hillshade (dark)": getV2Basemap("arcgis/hillshade/dark"),
        /*
        "arcgis/outdoor": getV2Basemap("arcgis/outdoor"),
        "arcgis/community": getV2Basemap("arcgis/community"),
        "arcgis/streets": getV2Basemap("arcgis/streets"),
        "arcgis/streets-relief": getV2Basemap("arcgis/streets-relief"),
        "arcgis/oceans": getV2Basemap("arcgis/oceans"),
        "arcgis/human-geography": getV2Basemap("arcgis/human-geography"),
        "arcgis/charted-territory": getV2Basemap("arcgis/charted-territory"),
        "arcgis/nova": getV2Basemap("arcgis/nova"),
        "osm/standard": getV2Basemap("osm/standard"),
        "osm/navigation": getV2Basemap("osm/navigation"),
        "osm/streets": getV2Basemap("osm/streets"),
        "osm/blueprint": getV2Basemap("osm/blueprint")
        */
    };

    // Information Panel

    var info = L.control({position:'topright'});

    info.onAdd = function (map) {
        this._div = L.DomUtil.create('div', 'info');
        this.update();
        return this._div;
    };

    // Update the control based on feature properties passed
    info.update = function (props) {
        this._div.innerHTML = (props ?
                               '<b>Information Panel</b><br /><b>Status:</b> ' + props.STATUS +
                               '<br /><b>Miles:</b> ' + parseFloat(props.MILES*5280).toFixed(2) + ' feet' +
                               '<br /><b>Plan:</b> ' + props.PLAN +
                               '<br /><b>Owner:</b> ' + props.Owner +
                               '<br /><b>Plan name:</b> ' + props.PlanName +
                               '<br /><b>Date:</b> ' + props.Date +
                               '<br /><b>Decade:</b> ' + props.DECADE
                               : '<b>Information Panel</b><br />Hover over an<br/> item for<br/>information');
    };

    info.addTo(map);

    // Hampstead Plans

    function HampsteadplansStyle(feature) {
        return {
            color: "yellow",
            weight: 2,
            opacity: 0.7,
            fillOpacity: 0.3,
            fillColor: "yellow"
        };
    }

    hampsteadplansLayer = L.geoJSON(hampsteadPlansData, {
        style: HampsteadplansStyle,
        onEachFeature: OnEachFeature,
        filter:
            function(feature, layer) {
                return (parseFloat(feature.properties.DECADE) <= maxYear  &&
                        parseFloat(feature.properties.DECADE) >= minYear);
            }
    });

    hampsteadplansLayer.addTo(map);

    slider.noUiSlider.on('update', function(values, handle) {
        minYear = values[0];
        maxYear = values[1];
        hampsteadplansLayer.clearLayers();
        hampsteadplansLayer.addData(hampsteadPlansData);
    })

    // Hampstead Trails

    function trailColor(b) {
        return b === "Blue"   ? '#0000FF' :
               b === "Green"  ? '#0000FF' :
               b === "Orange" ? '#FF8D42' :
               b === "Pink"   ? '#FF7FED' :
               b === "Purple" ? '#B200FF' :
               b === "Red"    ? '#FF0000' :
               b === "Yellow" ? '#F7FF00' :
               'Black';
    }

    function TrailStyle(feature) {
        return {
            color: trailColor(feature.properties.BLAZE),
            weight: 5,
            opacity: 1,
            fillOpacity: 0.7
        };
    }

    var trailLayer = L.geoJson.ajax("data/WestRoadConservationTrails.geojson", {
        style: TrailStyle,
        onEachFeature: OnEachFeature
    }).addTo(map);

    // Hampstead Stone Walls

    function StonewallColor(s) {
        return s === "Walked"        ? '#6A6A6A' :
               s === "Walked-Sparse" ? '#6A6A6A' :
               s === "Visual"        ? '#F7FF00' :
               s === "PLAN"          ? '#FFFFFF' :
               s === "PLAN-Sparse"   ? '#FFFFFF' :
               s === "Not There"     ? '#B0B0B0' :
               'Blue';
    }

    function StonewallStyle(feature) {
        return {
            color: StonewallColor(feature.properties.STATUS),
            weight: 3,
            opacity: 1,
            dashArray: '3',
            fillOpacity: 0.7
        };
    }

    var stonewallLayer = L.geoJson.ajax("data/StoneWalls.geojson", {
        style: StonewallStyle,
        onEachFeature: OnEachFeature
    });




    // MultiLayer Control

    function HighlightFeature(e) {
        var layer = e.target;

        layer.setStyle( {
            weight: 5,
            color: '#FF8F00',
            dashArray: '',
            fillColor: '#FF8F00',
            fillOpacity: 0.7
        });

        layer.bringToFront();
        info.update(layer.feature.properties);
    }

    function ResetHighlight(e) {
        if (trailLayer._map != null)
            trailLayer.resetStyle();
        if (stonewallLayer._map != null)
            stonewallLayer.resetStyle();
        if (hampsteadplansLayer._map != null)
            hampsteadplansLayer.resetStyle();

        info.update();
    }

    function ZoomToFeature(e) {
        map.fitBounds(e.target.getBounds());
    }

    function OnEachFeature(feature, layer) {
        layer.on( {
            mouseover: HighlightFeature,
            mouseout: ResetHighlight,
            click: ZoomToFeature
        });
    }

    var overlayMaps = {
        "Trails": trailLayer,
        "Stone Walls": stonewallLayer,
        "Hampstead Plans": hampsteadplansLayer
    };

    var layerControl = L.control.layers(basemapLayers, overlayMaps,{position:'topleft'}).addTo(map);

}