from django.contrib import admin
from django.urls import include, path

admin.site.site_header = "WSG debit orders"
admin.site.site_title = "WSG debit orders"
admin.site.index_title = "Account holders"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", include("welcome.urls")),
]
