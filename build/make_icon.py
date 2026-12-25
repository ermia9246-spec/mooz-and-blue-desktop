"""Generate Mooz Desktop icon (icon.png and multi-size icon.ico) using Pillow."""
import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
SIZE = 512

def make_icon():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Yellow & cyan over-ear headphones matching Mooz's latest look
    d.arc([74, 42, 438, 356], start=184, end=356, fill=(255, 196, 0, 255), width=28)
    d.arc([74, 42, 438, 356], start=205, end=224, fill=(53, 224, 255, 255), width=28)
    d.arc([74, 42, 438, 356], start=316, end=335, fill=(53, 224, 255, 255), width=28)

    # Headphone earcups (left & right, yellow with glowing cyan strip)
    d.rounded_rectangle([52, 174, 110, 336], radius=26, fill=(255, 196, 0, 255), outline=(122, 84, 24, 255), width=6)
    d.rounded_rectangle([72, 196, 90, 314], radius=9, fill=(53, 224, 255, 255))
    d.rounded_rectangle([402, 174, 460, 336], radius=26, fill=(255, 196, 0, 255), outline=(122, 84, 24, 255), width=6)
    d.rounded_rectangle([422, 196, 440, 314], radius=9, fill=(53, 224, 255, 255))

    # Outer dark-grey head shell
    d.rounded_rectangle([94, 114, 418, 396], radius=82, fill=(255, 179, 0, 255))
    # Silver bezel ring
    d.rounded_rectangle([118, 138, 394, 372], radius=66, outline=(122, 84, 32, 255), width=14)
    # Glossy black face screen
    d.rounded_rectangle([132, 152, 380, 358], radius=54, fill=(20, 28, 40, 255))

    # Top tiny camera lens
    d.ellipse([242, 160, 270, 188], fill=(38, 42, 52, 255))
    d.ellipse([250, 168, 262, 180], fill=(80, 130, 160, 255))

    # Glowing bright blue eyes (both eyes)
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.rounded_rectangle([162, 218, 242, 290], radius=22, fill=(41, 182, 255, 130))
    gd.rounded_rectangle([270, 218, 350, 290], radius=22, fill=(41, 182, 255, 130))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([168, 224, 236, 284], radius=18, fill=(41, 182, 255, 255))
    d.rounded_rectangle([276, 224, 344, 284], radius=18, fill=(41, 182, 255, 255))

    # Legs & feet
    d.rounded_rectangle([156, 392, 226, 466], radius=18, fill=(74, 58, 26, 255))
    d.rounded_rectangle([286, 392, 356, 466], radius=18, fill=(74, 58, 26, 255))
    d.rounded_rectangle([136, 444, 238, 480], radius=14, fill=(74, 58, 26, 255), outline=(122, 84, 32, 255), width=6)
    d.rounded_rectangle([274, 444, 376, 480], radius=14, fill=(74, 58, 26, 255), outline=(122, 84, 32, 255), width=6)

    png_path = os.path.join(OUT_DIR, "icon.png")
    ico_path = os.path.join(OUT_DIR, "icon.ico")
    img.resize((256, 256), Image.Resampling.LANCZOS).save(png_path, format="PNG")
    img.save(
        ico_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
    )
    print(f"Generated {png_path} and {ico_path}")

if __name__ == "__main__":
    make_icon()



