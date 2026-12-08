from django.urls import path

from . import views

app_name = "welcome"

urlpatterns = [
    path("", views.home, name="home"),
    path("address/", views.address_search, name="address_search"),
    path("address/here/", views.address_here, name="address_here"),
    path("preview/", views.preview, name="preview"),
    path("pdf/", views.pdf, name="pdf"),
    path("confirm/", views.confirm, name="confirm"),
]
