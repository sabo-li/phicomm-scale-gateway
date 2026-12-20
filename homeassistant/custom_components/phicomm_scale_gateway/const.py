"""Constants for the Phicomm Scale Gateway integration."""

DOMAIN = "phicomm_scale_gateway"

CONF_BASE_URL = "base_url"
CONF_API_TOKEN = "api_token"
CONF_SCAN_INTERVAL = "scan_interval"

DEFAULT_SCAN_INTERVAL = 30
MIN_SCAN_INTERVAL = 10
MAX_SCAN_INTERVAL = 3600

PLATFORMS = ["sensor", "binary_sensor", "button"]
