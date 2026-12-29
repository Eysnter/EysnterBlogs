import importlib.util, io, random, sys, unittest
from pathlib import Path
from PIL import Image
here=Path(__file__).resolve().parent
root=here.parent
candidate=root/"app"/"services"/"chat_media.py"
spec=importlib.util.spec_from_file_location("chat_media_quality_candidate",candidate)
media=importlib.util.module_from_spec(spec);sys.modules[spec.name]=media;spec.loader.exec_module(media)
def image_bytes(image,fmt="PNG",**kw):
 out=io.BytesIO();image.save(out,fmt,**kw);return out.getvalue()
def decoded(blob):
 with Image.open(io.BytesIO(blob)) as im:
  im.load();return im.copy()
class ChatOriginalQuality(unittest.TestCase):
 def test_original_dimensions_pixels_default_compression(self):
  img=Image.new("RGB",(2600,100))
  for x in range(2600):img.paste((x%255,(x*17)%255,(x*41)%255),(x,0,x+1,100))
  raw=image_bytes(img)
  original=media.validate_media(raw,"wide.png","image","original")
  std=media.validate_media(raw,"wide.png","image")
  self.assertEqual((original.width,original.height),(2600,100))
  self.assertEqual(decoded(original.body).tobytes(),img.tobytes())
  self.assertEqual(std.width,2048)
  self.assertEqual(original.mime,"image/webp")
  self.assertLessEqual(len(original.body),media.MAX_SMALL_BYTES)
 def test_alpha_and_metadata_removed(self):
  img=Image.new("RGBA",(5,5),(10,20,30,0))
  img.putpixel((2,3),(100,200,70,124));exif=Image.Exif();exif[0x010E]="privacy marker"
  raw=image_bytes(img,exif=exif.tobytes())
  result=media.validate_media(raw,"alpha.png","image","original")
  with Image.open(io.BytesIO(result.body)) as out:
   self.assertEqual(out.convert("RGBA").tobytes(),img.tobytes())
   self.assertNotIn("exif",out.info);self.assertNotIn("xmp",out.info);self.assertNotIn("icc_profile",out.info)
   self.assertEqual(len(out.getexif()),0)
 def test_exif_visual_orientation_no_metadata(self):
  img=Image.new("RGB",(17,31),"blue");exif=Image.Exif();exif[274]=6;exif[270]="private"
  result=media.validate_media(image_bytes(img,"JPEG",exif=exif.tobytes()),"turn.jpg","image","original")
  self.assertEqual((result.width,result.height),(31,17));self.assertEqual(len(decoded(result.body).getexif()),0)
 def test_security_and_limits(self):
  with self.assertRaisesRegex(media.MediaError,"尺寸"):media.validate_media(image_bytes(Image.new("RGB",(4097,1))),"wide.png","image","original")
  with self.assertRaisesRegex(media.MediaError,"大小"):media.validate_media(b"x"*(media.MAX_SMALL_BYTES+1),"huge.png","image","original")
  with self.assertRaises(media.MediaError):media.validate_media(b"not image","fake.png","image","original")
  with self.assertRaisesRegex(media.MediaError,"高清原尺寸"):media.validate_media(image_bytes(Image.new("RGB",(2,2))),"s.png","sticker","original")
  with self.assertRaises(media.MediaError):media.validate_media(b"x","s.png","image","bogus")
  out=io.BytesIO();Image.new("RGB",(10,10),"red").save(out,"GIF",save_all=True,append_images=[Image.new("RGB",(10,10),"blue")],duration=100,loop=0)
  with self.assertRaisesRegex(media.MediaError,"静态"):media.validate_media(out.getvalue(),"animated.gif","image","original")
 def test_original_output_limit(self):
  img=Image.frombytes("RGB",(3000,1000),random.Random(1).randbytes(9_000_000))
  raw=image_bytes(img,"JPEG",quality=85)
  self.assertLess(len(raw),media.MAX_SMALL_BYTES)
  with self.assertRaisesRegex(media.MediaError,"原尺寸.*5 MB"):media.validate_media(raw,"busy.jpg","image","original")
if __name__=="__main__":unittest.main(verbosity=2)
