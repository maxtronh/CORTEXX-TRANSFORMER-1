"""Custom exceptions for NEO Analytics API client."""


class NEOAPIError(Exception):
    """Base exception for NEO API errors."""

    def __init__(self, message: str, details: dict | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}


class NEOAPIHTTPError(NEOAPIError):
    """HTTP error from the API."""

    def __init__(self, message: str, status_code: int, response_text: str | None = None, details: dict | None = None):
        super().__init__(message, details)
        self.status_code = status_code
        self.response_text = response_text


class NEOAPIParseError(NEOAPIError):
    """Error parsing API response."""

    def __init__(self, message: str, raw_data: str | bytes | None = None, details: dict | None = None):
        super().__init__(message, details)
        self.raw_data = raw_data


class NEOAPITimeoutError(NEOAPIError):
    """Request timeout error."""

    def __init__(self, message: str, timeout: float | None = None, details: dict | None = None):
        super().__init__(message, details)
        self.timeout = timeout


class NEOAPIRateLimitError(NEOAPIHTTPError):
    """Rate limit exceeded error."""

    def __init__(self, message: str, retry_after: float | None = None, details: dict | None = None):
        super().__init__(message, 429, details=details)
        self.retry_after = retry_after


class NEOAPIValidationError(NEOAPIError):
    """Request validation error."""

    def __init__(self, message: str, field: str | None = None, details: dict | None = None):
        super().__init__(message, details)
        self.field = field
